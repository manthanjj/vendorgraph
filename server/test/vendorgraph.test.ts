import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AxiosInstance } from "axios";
import { describe, expect, it, vi } from "vitest";
import { Executor } from "../src/executor/executor.js";
import {
  type ApiRequestLogInput,
  type ApiRequestStore,
  type IntegrationStateStore,
  MemoryCacheStore,
} from "../src/executor/stores.js";
import { matchCatalogDomain } from "../src/modules/vendorgraph/catalog/matcher.js";
import { extractObservationsFromHtml } from "../src/modules/vendorgraph/extract/html-extractor.js";
import { pickKeyPages } from "../src/modules/vendorgraph/extract/page-picker.js";
import { computeRelationshipConfidence } from "../src/modules/vendorgraph/graph/confidence.js";
import {
  InvestigationRunner,
  type VendorGraphSseEvent,
} from "../src/modules/vendorgraph/investigation/runner.js";
import { MemoryVendorGraphStore } from "../src/modules/vendorgraph/investigation/store.js";
import { validateTarget } from "../src/modules/vendorgraph/security/target-validation.js";

class MemoryApiStore implements ApiRequestStore {
  readonly entries: ApiRequestLogInput[] = [];
  async record(entry: ApiRequestLogInput): Promise<string> {
    this.entries.push(entry);
    return `req_${this.entries.length}`;
  }
}

class NoopStateStore implements IntegrationStateStore {
  async recordOutcome(): Promise<void> {}
}

describe("VendorGraph Stage 7 (security, extraction, catalog, runner)", () => {
  it("rejects unsafe targets and normalizes valid domains", async () => {
    const publicDns = async () => [{ address: "104.18.0.1", family: 4 }];
    const privateDns = async () => [{ address: "10.0.0.5", family: 4 }];

    expect((await validateTarget("127.0.0.1", publicDns)).ok).toBe(false);
    expect((await validateTarget("http://[::1]/", publicDns)).ok).toBe(false);
    expect((await validateTarget("localhost", publicDns)).ok).toBe(false);
    expect((await validateTarget("internal.local", publicDns)).ok).toBe(false);
    expect((await validateTarget("ftp://razorpay.com", publicDns)).ok).toBe(false);
    expect((await validateTarget("razorpay.com", privateDns)).ok).toBe(false);

    const nameRes = await validateTarget("Razorpay", publicDns);
    expect(nameRes.ok).toBe(false);
    if (!nameRes.ok) expect(nameRes.code).toBe("NEEDS_CONFIRMATION");

    const okRes = await validateTarget("https://dashboard.razorpay.com/app", publicDns);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.registrableDomain).toBe("razorpay.com");
      expect(okRes.homepageUrl).toBe("https://razorpay.com/");
    }
  });

  it("extracts observations, picks key pages, matches catalog, and scores confidence", () => {
    const html = `
      <html>
        <head>
          <script src="https://www.googletagmanager.com/gtm.js?id=GTM-1234"></script>
          <link rel="preconnect" href="https://cdn.razorpay.com" />
          <link rel="stylesheet" href="/assets/app.css" />
        </head>
        <body>
          <a href="/login">Login</a>
          <a href="/pricing">Pricing</a>
          <a href="https://support.freshdesk.com/help">Support</a>
          <script>var x = "https://unknown-tracker.example.org/ping";</script>
        </body>
      </html>
    `;

    const pages = pickKeyPages(html, "https://razorpay.com/", "razorpay.com", 4);
    expect(pages.map((p) => p.pageType)).toEqual(["LOGIN", "PRICING"]);

    const obs = extractObservationsFromHtml({
      html,
      pageUrl: "https://razorpay.com/",
      companyDomain: "razorpay.com",
      catalogueDomains: new Set(["freshdesk.com", "googletagmanager.com"]),
    });

    expect(obs.some((o) => o.registrableDomain === "razorpay.com" && o.isFirstParty)).toBe(true);
    expect(obs.some((o) => o.registrableDomain === "googletagmanager.com" && !o.isFirstParty)).toBe(true);
    expect(obs.some((o) => o.registrableDomain === "freshdesk.com" && o.tag === "a")).toBe(true);
    expect(obs.some((o) => o.registrableDomain === "example.org" && o.tag === "inline-script")).toBe(true);

    expect(matchCatalogDomain("googletagmanager.com")?.provider).toBe("Google Tag Manager");
    expect(
      computeRelationshipConfidence({
        relationshipClass: "OBSERVED_TECHNICAL",
        inlineScriptOnly: false,
        identifiedBy: "CATALOG",
      }),
    ).toBe(0.95);
    expect(
      computeRelationshipConfidence({
        relationshipClass: "OBSERVED_TECHNICAL",
        inlineScriptOnly: true,
        identifiedBy: "CATALOG",
      }),
    ).toBe(0.7);
  });

  it("runs InvestigationRunner end-to-end with escalation, artifacts, and SSE events", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-art-"));
    const bigHtml = `
      <html>
        <head>
          <script src="https://www.googletagmanager.com/gtm.js?id=GTM-TEST1"></script>
          <script src="https://js.sentry-cdn.com/abc.min.js"></script>
        </head>
        <body>
          <a href="/login">Login</a>
          <p>${"Razorpay fintech payment gateway ".repeat(200)}</p>
        </body>
      </html>
    `;
    const loginHtml = `
      <html>
        <body>
          <script src="https://www.recaptcha.net/recaptcha/api.js"></script>
          <p>${"Login page content ".repeat(300)}</p>
        </body>
      </html>
    `;
    const pngBuf = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    const getMock = vi
      .fn()
      // 1st homepage try (dynamic=false) -> too small (<5KB) -> escalates
      .mockResolvedValueOnce({ data: "<html>tiny</html>", status: 200, headers: {} })
      // 2nd homepage try (dynamic=true) -> succeeds
      .mockResolvedValueOnce({ data: bigHtml, status: 200, headers: {} })
      // Screenshot
      .mockResolvedValueOnce({ data: pngBuf, status: 200, headers: { "content-type": "image/png" } })
      // Picked /login page
      .mockResolvedValueOnce({ data: loginHtml, status: 200, headers: {} });

    const executor = new Executor({
      http: { get: getMock } as unknown as AxiosInstance,
      store: new MemoryApiStore(),
      stateStore: new NoopStateStore(),
      cacheStore: new MemoryCacheStore(),
      providerApiKeys: { scrapingdog: "k1" },
    });

    const store = new MemoryVendorGraphStore();
    const runner = new InvestigationRunner(
      store,
      executor,
      async () => [{ address: "104.18.0.1", family: 4 }],
      tmpDir,
      // Offline LLM stub: tests must never call the real Gemini API.
      {
        name: "stub",
        isEnabled: () => true,
        isConfigured: () => true,
        modelFor: () => "stub",
        getLastError: () => null,
        parseStructured: async () =>
          ({
            ok: true,
            data: { items: [] },
            meta: { api: "stub", credits: 0, durationMs: 1, cacheHit: false },
          }) as never,
      },
    );

    const events: VendorGraphSseEvent[] = [];
    const started = await runner.startInvestigation({
      target: "razorpay.com",
      budgetCredits: 150,
      includeHistory: false,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const unsub = runner.subscribe(started.investigation.id, (ev) => {
      events.push(ev);
    });

    // Wait until the run finishes instead of a fixed 80 ms sleep.
    for (let i = 0; i < 100; i++) {
      const d = await store.getInvestigation(started.investigation.id);
      if (d && d.investigation.status !== "RUNNING" && d.investigation.status !== "QUEUED") break;
      await new Promise((r) => setTimeout(r, 50));
    }
    unsub();

    const detail = await store.getInvestigation(started.investigation.id);
    expect(detail).not.toBeNull();
    expect(detail!.investigation.status).toBe("COMPLETED");
    expect(detail!.investigation.creditsUsed).toBe(16); // 1 + 5 + 5 + 5
    expect(detail!.snapshots).toHaveLength(2);
    expect(detail!.observationsCount).toBeGreaterThanOrEqual(3);
    expect(
      detail!.relationships.some(
        (r) =>
          r.providerName === "Google Tag Manager" &&
          r.class === "OBSERVED_TECHNICAL",
      ),
    ).toBe(true);
    expect(
      detail!.relationships.some(
        (r) => r.providerName === "Sentry" && r.class === "OBSERVED_TECHNICAL",
      ),
    ).toBe(true);
    expect(events.some((e) => e.type === "done")).toBe(true);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
