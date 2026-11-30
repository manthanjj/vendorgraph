import fs from "node:fs";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import os from "node:os";
import path from "node:path";
import type { Express } from "express";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { SessionRunner } from "../src/engine/session-runner.js";
import { MemoryResearchStore } from "../src/engine/session-store.js";
import { Executor } from "../src/executor/executor.js";
import {
  storeBinaryArtifact,
  storeHtmlArtifact,
} from "../src/modules/vendorgraph/evidence/store.js";
import { InvestigationRunner } from "../src/modules/vendorgraph/investigation/runner.js";
import { MemoryVendorGraphStore } from "../src/modules/vendorgraph/investigation/store.js";
import { OpenAILlmProvider } from "../src/providers/llm/openai.js";

async function injectGet(app: Express, url: string) {
  return new Promise<{
    status: number;
    headers: Record<string, string | string[] | undefined>;
    body: Buffer;
  }>((resolve, reject) => {
    const socket = new Socket();
    const req = new IncomingMessage(socket);
    req.method = "GET";
    req.url = url;
    req.headers = { host: "localhost" };

    const res = new ServerResponse(req);
    const chunks: Buffer[] = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = ((chunk: unknown, ...args: unknown[]) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return origWrite(chunk as any, ...(args as any[]));
    }) as typeof res.write;

    res.end = ((chunk?: unknown, ...args: unknown[]) => {
      if (chunk && typeof chunk !== "function") {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const out = origEnd(chunk as any, ...(args as any[]));
      const headers: Record<string, string | string[] | undefined> = {};
      for (const [k, v] of Object.entries(res.getHeaders())) {
        headers[k.toLowerCase()] = v as string | string[] | undefined;
      }
      resolve({
        status: res.statusCode,
        headers,
        body: Buffer.concat(chunks),
      });
      return out;
    }) as typeof res.end;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    app(req as any, res as any, (err?: unknown) => {
      if (err) reject(err);
    });
    queueMicrotask(() => req.push(null));
  });
}

describe("VendorGraph Evidence Replay & Artifacts routes", () => {
  it("returns relationship evidence replay and serves artifacts safely", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-replay-"));
    const vgStore = new MemoryVendorGraphStore();
    const company = await vgStore.upsertCompany("razorpay.com");
    const prov = await vgStore.upsertProvider({
      name: "Google Tag Manager",
      category: "TAG_MANAGER",
      identifiedBy: "CATALOG",
      registrableDomain: "googletagmanager.com",
    });

    const htmlText = "<html><script src='https://www.googletagmanager.com/gtm.js'></script></html>";
    const htmlMeta = storeHtmlArtifact(htmlText, tmpDir);
    const htmlArt = await vgStore.createArtifact({
      sourceType: "SCRAPE_LIVE",
      sourceUrl: "https://razorpay.com/",
      capturedAt: new Date("2026-11-30T10:00:00Z"),
      ...htmlMeta,
    });

    const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const pngMeta = storeBinaryArtifact(pngBytes, "image/png", "png", tmpDir);
    const pngArt = await vgStore.createArtifact({
      sourceType: "SCREENSHOT",
      sourceUrl: "https://razorpay.com/",
      capturedAt: new Date("2026-11-30T10:00:00Z"),
      ...pngMeta,
    });

    const rel = await vgStore.upsertRelationshipWithEvidence({
      companyId: company.id,
      providerId: prov.id,
      class: "OBSERVED_TECHNICAL",
      confidence: 0.95,
      explanation: "Google Tag Manager was observed via script[src] on HOMEPAGE.",
      firstSeenAt: new Date("2026-11-30T10:00:00Z"),
      lastSeenAt: new Date("2026-11-30T10:00:00Z"),
      evidences: [
        {
          artifactId: htmlArt.id,
          sourceType: "SCRAPE_LIVE",
          sourceUrl: "https://razorpay.com/",
          excerpt: "<script src='https://www.googletagmanager.com/gtm.js'></script>",
          observedAt: new Date("2026-11-30T10:00:00Z"),
          method: "script[src] on homepage page",
        },
      ],
    });

    const llm = new OpenAILlmProvider({ apiKey: "" });
    const app = createApp({
      runner: new SessionRunner(new MemoryResearchStore(), llm),
      executor: new Executor({ providerApiKeys: {} }),
      vgRunner: new InvestigationRunner(vgStore, new Executor({ providerApiKeys: {} }), undefined, tmpDir, llm),
    });

    const evRes = await injectGet(
      app,
      `/api/vendorgraph/relationships/${rel.id}/evidence`,
    );
    expect(evRes.status).toBe(200);
    const evJson = JSON.parse(evRes.body.toString("utf8")) as {
      relationship: { class: string; confidence: number; ruleUsed: string };
      evidences: Array<{ sourceUrl: string; artifactSha256: string; isArchived: boolean }>;
    };
    expect(evJson.relationship.class).toBe("OBSERVED_TECHNICAL");
    expect(evJson.relationship.confidence).toBe(0.95);
    expect(evJson.evidences[0]?.sourceUrl).toBe("https://razorpay.com/");
    expect(evJson.evidences[0]?.artifactSha256).toBe(htmlMeta.sha256);
    expect(evJson.evidences[0]?.isArchived).toBe(false);

    // HTML artifact must be served as text/plain attachment, never text/html
    const htmlGet = await injectGet(app, `/api/artifacts/${htmlArt.id}`);
    expect(htmlGet.status).toBe(200);
    expect(String(htmlGet.headers["content-type"])).toContain("text/plain");
    expect(String(htmlGet.headers["content-disposition"])).toContain("attachment");
    expect(htmlGet.body.toString("utf8")).toBe(htmlText);

    // Image artifact must be served inline
    const pngGet = await injectGet(app, `/api/artifacts/${pngArt.id}`);
    expect(pngGet.status).toBe(200);
    expect(String(pngGet.headers["content-type"])).toBe("image/png");
    expect(String(pngGet.headers["content-disposition"])).toBe("inline");
    expect(pngGet.body.equals(pngBytes)).toBe(true);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
