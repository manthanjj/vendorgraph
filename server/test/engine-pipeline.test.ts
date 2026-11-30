import { AxiosError, type AxiosInstance, type AxiosResponse } from "axios";
import { describe, expect, it, vi } from "vitest";
import {
  type ResearchSseEvent,
  SessionRunner,
} from "../src/engine/session-runner.js";
import { MemoryResearchStore } from "../src/engine/session-store.js";
import type { SynthesizedReport } from "../src/engine/synthesize.js";
import { validateClaims } from "../src/engine/validate-claims.js";
import { Executor } from "../src/executor/executor.js";
import type {
  ApiRequestLogInput,
  ApiRequestStore,
  IntegrationStateStore,
} from "../src/executor/stores.js";
import type { LlmProvider } from "../src/providers/llm/types.js";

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

describe("Engine E6 full pipeline (understand -> plan -> collect -> normalize -> resolve -> reason -> validate-claims -> gaps -> synthesize)", () => {
  it("validates claim rules in code (invented id, ungrounded number, OFFICIAL, CORROBORATED, FORECAST)", () => {
    const records = [
      {
        recordId: "rec_1",
        sourceId: "src_1",
        url: "https://example.com/bisleri",
        title: "Bisleri Jaipur Info",
        kind: "listing",
        data: { plants: 54, deposit: 500000 },
      },
      {
        recordId: "rec_2",
        sourceId: "src_2",
        url: "https://another-site.in/water",
        title: "Jaipur Distributors",
        kind: "listing",
        data: { plants: 54 },
      },
    ];

    const { accepted, dropped } = validateClaims(
      [
        {
          sectionKey: "keyFindings",
          text: "Bisleri has 54 plants across India.",
          state: "CORROBORATED",
          confidence: 0.9,
          evidenceRecordIds: ["rec_1", "rec_2"],
          computation: null,
        },
        {
          sectionKey: "keyFindings",
          text: "Invented citation claim.",
          state: "OBSERVED",
          confidence: 0.9,
          evidenceRecordIds: ["rec_invented"],
          computation: null,
        },
        {
          sectionKey: "keyFindings",
          text: "Bisleri has 999 secret warehouses.",
          state: "OBSERVED",
          confidence: 0.8,
          evidenceRecordIds: ["rec_1"],
          computation: null,
        },
        {
          sectionKey: "keyFindings",
          text: "Estimated monthly volume is 12000 bottles.",
          state: "ESTIMATED",
          confidence: 0.6,
          evidenceRecordIds: ["rec_1"],
          computation: "400 bottles/day * 30 days",
        },
        {
          sectionKey: "keyFindings",
          text: "Official FSSAI rule.",
          state: "OFFICIAL",
          confidence: 0.9,
          evidenceRecordIds: ["rec_1"],
          computation: null,
        },
        {
          sectionKey: "keyFindings",
          text: "Single-domain corroborated.",
          state: "CORROBORATED",
          confidence: 0.8,
          evidenceRecordIds: ["rec_1"],
          computation: null,
        },
        {
          sectionKey: "keyFindings",
          text: "Forecast outside scenarios.",
          state: "FORECAST",
          confidence: 0.5,
          evidenceRecordIds: ["rec_1"],
          computation: null,
        },
      ],
      records,
    );

    expect(accepted).toHaveLength(2);
    expect(dropped.map((d) => d.reason)).toEqual([
      "NO_VALID_EVIDENCE_IDS",
      "UNGROUNDED_NUMBER:999",
      "OFFICIAL_REQUIRES_OFFICIAL_DOMAIN",
      "CORROBORATED_REQUIRES_TWO_DOMAINS",
      "FORECAST_OUTSIDE_SCENARIOS",
    ]);
  });

  it("reaches COMPLETED with mocked executor & LLM and drops invented evidence ids", async () => {
    const getMock = vi.fn().mockResolvedValue({
      data: {
        organic_results: [
          {
            title: "Bisleri Distributorship Jaipur",
            link: "https://bisleri.com/distributorship",
            source: "Bisleri",
            snippet: "Apply for Bisleri distributorship with 1000 sq ft space.",
            rank: 1,
          },
        ],
      },
      status: 200,
      headers: {},
    });

    const executor = new Executor({
      http: { get: getMock } as unknown as AxiosInstance,
      store: new MemoryApiStore(),
      stateStore: new NoopStateStore(),
      providerApiKeys: { scrapingdog: "k1" },
    });

    const llm: LlmProvider = {
      name: "gemini",
      isEnabled: () => true,
      isConfigured: () => true,
      modelFor: () => "gemini-2.5-flash",
      getLastError: () => null,
      parseStructured: vi
        .fn()
        // 1. understand
        .mockResolvedValueOnce({
          ok: true,
          data: {
            supported: true,
            outcome: "plan",
            reason: null,
            clarifyingQuestion: null,
            intent: "Bisleri distribution in Jaipur",
            entities: ["Bisleri", "Jaipur"],
            location: "Jaipur",
            timeContext: null,
            recommendedPlaybooks: ["business_opportunity"],
          },
          meta: { api: "gemini", credits: 0, durationMs: 10, cacheHit: false },
        })
        // 2. plan
        .mockResolvedValueOnce({
          ok: true,
          data: {
            playbooks: ["business_opportunity"],
            tasks: [
              {
                taskId: "t1",
                purpose: "Search Bisleri distributorship",
                capability: "web_search",
                registryId: "sd.google_search",
                inputJson: JSON.stringify({
                  query: "Bisleri distributorship Jaipur",
                  country: "in",
                }),
                dependsOn: [],
                priority: 9,
              },
            ],
          },
          meta: { api: "gemini", credits: 0, durationMs: 10, cacheHit: false },
        })
        // 3. reason
        .mockImplementationOnce(async (req) => {
          const match = req.userPrompt.match(/"recordId":\s*"([^"]+)"/);
          const realId = match?.[1] ?? "rec_missing";
          return {
            ok: true,
            data: {
              summary: "Bisleri distributorship requires 1000 sq ft space.",
              claims: [
                {
                  sectionKey: "keyFindings",
                  text: "Bisleri distributorship requires 1000 sq ft space.",
                  state: "OBSERVED",
                  confidence: 0.9,
                  evidenceRecordIds: [realId],
                  computation: null,
                },
                {
                  sectionKey: "keyFindings",
                  text: "Invented evidence id claim.",
                  state: "OBSERVED",
                  confidence: 0.9,
                  evidenceRecordIds: ["rec_invented_999"],
                  computation: null,
                },
              ],
              opportunities: ["Growing bottled water demand in Jaipur"],
              risks: ["High competition"],
              unknowns: [],
            },
            meta: { api: "gemini", credits: 0, durationMs: 10, cacheHit: false },
          };
        }),
    };

    const store = new MemoryResearchStore();
    const runner = new SessionRunner(store, llm, executor);
    const events: ResearchSseEvent[] = [];

    const session = await runner.startSession({
      question: "How can I start a Bisleri water distribution business in Jaipur?",
      mode: "QUICK",
    });

    await new Promise<void>((resolve) => {
      runner.subscribe(session.id, (ev) => {
        events.push(ev);
        if (ev.type === "done") resolve();
      });
    });

    const detail = await store.getSession(session.id);
    const report = await store.getLatestReport(session.id);
    const sections = report?.sections as SynthesizedReport;

    expect(detail?.session.status).toBe("COMPLETED");
    expect(detail?.session.creditsUsed).toBe(25);
    expect(sections.methodology.claimsAccepted).toBe(1);
    expect(sections.methodology.claimsDropped).toBe(1);
    expect(sections.sources.length).toBeGreaterThanOrEqual(1);
    expect(events.some((e) => e.type === "understand")).toBe(true);
    expect(events.some((e) => e.type === "plan")).toBe(true);
    expect(events.some((e) => e.type === "claim")).toBe(true);
    expect(events.some((e) => e.type === "report")).toBe(true);
  });

  it("turns a failing API into a gap and finishes PARTIAL without crashing", async () => {
    const err503 = new AxiosError("Service unavailable");
    err503.response = {
      data: { error: "down" },
      status: 503,
      statusText: "Service Unavailable",
      headers: {},
      config: {} as AxiosResponse["config"],
    };
    const getMock = vi.fn().mockRejectedValue(err503);

    const executor = new Executor({
      http: { get: getMock } as unknown as AxiosInstance,
      store: new MemoryApiStore(),
      stateStore: new NoopStateStore(),
      sleep: async () => {},
      providerApiKeys: { scrapingdog: "k1" },
    });

    const llm: LlmProvider = {
      name: "gemini",
      isEnabled: () => true,
      isConfigured: () => true,
      modelFor: () => "gemini-2.5-flash",
      getLastError: () => null,
      parseStructured: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          data: {
            supported: true,
            outcome: "plan",
            reason: null,
            clarifyingQuestion: null,
            intent: "Test gap",
            entities: [],
            location: null,
            timeContext: null,
            recommendedPlaybooks: ["universal"],
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false },
        })
        .mockResolvedValueOnce({
          ok: true,
          data: {
            playbooks: ["universal"],
            tasks: [
              {
                taskId: "t1",
                purpose: "Search",
                capability: "web_search",
                registryId: "sd.google_search",
                inputJson: JSON.stringify({ query: "bisleri" }),
                dependsOn: [],
                priority: 8,
              },
            ],
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false },
        }),
    };

    const store = new MemoryResearchStore();
    const runner = new SessionRunner(store, llm, executor);
    const events: ResearchSseEvent[] = [];

    const session = await runner.startSession({
      question: "Bisleri test",
      mode: "QUICK",
    });

    await new Promise<void>((resolve) => {
      runner.subscribe(session.id, (ev) => {
        events.push(ev);
        if (ev.type === "done") resolve();
      });
    });

    const detail = await store.getSession(session.id);
    const report = await store.getLatestReport(session.id);
    const sections = report?.sections as SynthesizedReport;

    expect(detail?.session.status).toBe("PARTIAL");
    expect(events.some((e) => e.type === "gap")).toBe(true);
    expect(sections.methodology.gaps.length).toBeGreaterThanOrEqual(1);
  });
});
