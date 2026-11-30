import type { AxiosInstance } from "axios";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import type { Express } from "express";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { estimateAndTrimTasks } from "../src/engine/estimate.js";
import { MODE_LIMITS } from "../src/engine/modes.js";
import type { ValidatedPlanTask } from "../src/engine/plan.js";
import { SessionRunner } from "../src/engine/session-runner.js";
import { MemoryResearchStore } from "../src/engine/session-store.js";
import { Executor } from "../src/executor/executor.js";
import {
  type ApiRequestLogInput,
  type ApiRequestStore,
  type IntegrationStateStore,
  MemoryCacheStore,
} from "../src/executor/stores.js";
import { ScrapingdogClient } from "../src/integrations/scrapingdog/client.js";
import { OpenAILlmProvider } from "../src/providers/llm/openai.js";
import type { LlmProvider } from "../src/providers/llm/types.js";
import { getSpec } from "../src/registry/index.js";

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

function makeTask(
  taskId: string,
  priority: number,
  estimatedCredits: number,
): ValidatedPlanTask {
  return {
    taskId,
    purpose: `Task ${taskId}`,
    capability: "web_search",
    registryId: "sd.google_search",
    input: { query: `q_${taskId}`, country: "in" },
    dependsOn: [],
    priority,
    estimatedCredits,
  };
}

async function runAndAwaitSession(
  runner: SessionRunner,
  question: string,
  mode: "QUICK" | "STANDARD" | "DEEP",
) {
  const session = await runner.startSession({ question, mode });
  await new Promise<void>((resolve) => {
    runner.subscribe(session.id, (ev) => {
      if (ev.type === "done") resolve();
    });
  });
  return session.id;
}

async function inject(
  app: Express,
  opts: { method: string; url: string; body?: unknown },
): Promise<{ status: number; json: <T>() => T }> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const req = new IncomingMessage(socket);
    req.method = opts.method;
    req.url = opts.url;

    const rawBody =
      opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
    req.headers = {
      host: "localhost",
      ...(rawBody
        ? {
            "content-type": "application/json",
            "content-length": String(Buffer.byteLength(rawBody)),
          }
        : {}),
    };

    const res = new ServerResponse(req);
    const chunks: Buffer[] = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = ((chunk: unknown, ...args: unknown[]) => {
      if (chunk) {
        chunks.push(
          Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)),
        );
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return origWrite(chunk as any, ...(args as any[]));
    }) as typeof res.write;

    res.end = ((chunk?: unknown, ...args: unknown[]) => {
      if (chunk && typeof chunk !== "function") {
        chunks.push(
          Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)),
        );
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const out = origEnd(chunk as any, ...(args as any[]));
      const text = Buffer.concat(chunks).toString("utf8");
      resolve({
        status: res.statusCode,
        json: <T>() => JSON.parse(text) as T,
      });
      return out;
    }) as typeof res.end;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    app(req as any, res as any, (err?: unknown) => {
      if (err) reject(err);
    });

    queueMicrotask(() => {
      if (rawBody !== undefined) {
        req.push(Buffer.from(rawBody));
      }
      req.push(null);
    });
  });
}

function makeMockExecutor(httpData?: unknown): Executor {
  const getMock = vi.fn().mockResolvedValue({
    data: httpData ?? {
      organic_results: [
        {
          title: "Bisleri Distributorship Jaipur",
          link: "https://bisleri.com/distributorship",
          source: "Bisleri",
          snippet: "Bisleri has 54 plants and requires 1000 sq ft.",
          rank: 1,
        },
      ],
    },
    status: 200,
    headers: {},
  });
  return new Executor({
    http: { get: getMock } as unknown as AxiosInstance,
    store: new MemoryApiStore(),
    stateStore: new NoopStateStore(),
    cacheStore: new MemoryCacheStore(),
    providerApiKeys: { scrapingdog: "k1" },
  });
}

describe("MODE_LIMITS, estimate trimming, session limits, and 24h cache persistence", () => {
  it("defines exact MODE_LIMITS for QUICK, STANDARD, and DEEP", () => {
    expect(MODE_LIMITS.QUICK).toEqual({
      rounds: 1,
      maxCalls: 8,
      credits: 60,
      wallTimeMs: 90_000,
      maxTokens: 40_000,
      targetCalls: 5,
      minCapabilities: 3,
      maxReasonRecords: 30,
    });
    expect(MODE_LIMITS.STANDARD).toEqual({
      rounds: 2,
      maxCalls: 20,
      credits: 200,
      wallTimeMs: 180_000,
      maxTokens: 120_000,
      targetCalls: 12,
      minCapabilities: 5,
      maxReasonRecords: 60,
    });
    expect(MODE_LIMITS.DEEP).toEqual({
      rounds: 3,
      maxCalls: 40,
      credits: 500,
      wallTimeMs: 300_000,
      maxTokens: 250_000,
      targetCalls: 25,
      minCapabilities: 7,
      maxReasonRecords: 120,
    });
  });

  it("trims lowest-priority tasks when over credits or maxCalls with BUDGET_TRIMMED", () => {
    const tasks = [
      makeTask("t_low", 2, 10),
      makeTask("t_high", 9, 30),
      makeTask("t_mid", 5, 25),
    ];

    // Credit trimming: total 65 > 60 -> drops t_low (priority 2)
    const creditTrim = estimateAndTrimTasks(tasks, 60, 8);
    expect(creditTrim.rawEstimatedCredits).toBe(65);
    expect(creditTrim.totalEstimatedCredits).toBe(55);
    expect(creditTrim.keptTasks.map((t) => t.taskId)).toEqual(["t_high", "t_mid"]);
    expect(creditTrim.trimmedTasks).toHaveLength(1);
    expect(creditTrim.trimmedTasks[0].taskId).toBe("t_low");

    // Call-count trimming: 3 tasks > maxCalls 2 -> drops t_low even though credits fit
    const callTrim = estimateAndTrimTasks(tasks, 500, 2);
    expect(callTrim.keptTasks.map((t) => t.taskId)).toEqual(["t_high", "t_mid"]);
    expect(callTrim.trimmedTasks.map((t) => t.taskId)).toEqual(["t_low"]);
  });

  it("stops session with TOKEN_LIMIT when LLM tokens exceed maxTokens", async () => {
    const store = new MemoryResearchStore();
    const executor = makeMockExecutor();
    const llm: LlmProvider = {
      name: "gemini",
      isEnabled: () => true,
      isConfigured: () => true,
      modelFor: () => "gemini-2.5-flash",
      getLastError: () => null,
      parseStructured: vi
        .fn()
        // understand
        .mockResolvedValueOnce({
          ok: true,
          data: {
            supported: true,
            outcome: "plan",
            reason: null,
            clarifyingQuestion: null,
            intent: "Bisleri Jaipur",
            entities: ["Bisleri"],
            location: "Jaipur",
            timeContext: null,
            recommendedPlaybooks: ["business_opportunity"],
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 15_000 },
        })
        // plan
        .mockResolvedValueOnce({
          ok: true,
          data: {
            playbooks: ["business_opportunity"],
            tasks: [
              {
                taskId: "t1",
                purpose: "Search Bisleri",
                capability: "web_search",
                registryId: "sd.google_search",
                inputJson: JSON.stringify({ query: "Bisleri Jaipur", country: "in" }),
                dependsOn: [],
                priority: 9,
              },
            ],
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 15_000 },
        })
        // reason pushes total tokens to 45_000 > QUICK maxTokens (40_000)
        .mockImplementationOnce(async (req) => {
          const match = req.userPrompt.match(/"recordId":\s*"([^"]+)"/);
          const realId = match?.[1] ?? "rec_1";
          return {
            ok: true,
            data: {
              summary: "Bisleri has 54 plants.",
              claims: [
                {
                  sectionKey: "keyFindings",
                  text: "Bisleri has 54 plants.",
                  state: "OBSERVED",
                  confidence: 0.8,
                  evidenceRecordIds: [realId],
                  computation: null,
                },
              ],
              opportunities: [],
              risks: [],
              unknowns: ["Need pricing"],
            },
            meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 15_000 },
          };
        }),
    };

    const runner = new SessionRunner(store, llm, executor);
    const id = await runAndAwaitSession(runner, "Bisleri Jaipur", "QUICK");

    const final = await store.getSession(id);
    expect(final?.session.status).toBe("COMPLETED");
    expect(final?.session.stopReason).toBe("TOKEN_LIMIT");
  });

  it("stops session with TIME_LIMIT when wallTimeMs is exceeded", async () => {
    let clock = 1_000_000;
    const store = new MemoryResearchStore();
    const executor = makeMockExecutor();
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
            intent: "Bisleri Jaipur",
            entities: ["Bisleri"],
            location: "Jaipur",
            timeContext: null,
            recommendedPlaybooks: ["business_opportunity"],
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
        })
        .mockResolvedValueOnce({
          ok: true,
          data: {
            playbooks: ["business_opportunity"],
            tasks: [
              {
                taskId: "t1",
                purpose: "Search Bisleri",
                capability: "web_search",
                registryId: "sd.google_search",
                inputJson: JSON.stringify({ query: "Bisleri Jaipur", country: "in" }),
                dependsOn: [],
                priority: 9,
              },
            ],
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
        })
        .mockImplementationOnce(async (args) => {
          // reason: advance clock past QUICK wallTimeMs (90_000)
          clock += 95_000;
          const match = args.userPrompt.match(/"recordId":\s*"([^"]+)"/);
          const realId = match?.[1] ?? "rec_1";
          return {
            ok: true,
            data: {
              summary: "Bisleri has 54 plants.",
              claims: [
                {
                  sectionKey: "keyFindings",
                  text: "Bisleri has 54 plants.",
                  state: "OBSERVED",
                  confidence: 0.8,
                  evidenceRecordIds: [realId],
                  computation: null,
                },
              ],
              opportunities: [],
              risks: [],
              unknowns: ["Still missing details"],
            },
            meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
          };
        }),
    };

    const runner = new SessionRunner(store, llm, executor, () => clock);
    const id = await runAndAwaitSession(runner, "Bisleri Jaipur", "QUICK");

    const final = await store.getSession(id);
    expect(final?.session.status).toBe("COMPLETED");
    expect(final?.session.stopReason).toBe("TIME_LIMIT");
  });

  it("stops session with NO_GAPS when no open gaps remain", async () => {
    const store = new MemoryResearchStore();
    const executor = makeMockExecutor();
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
            intent: "Bisleri Jaipur",
            entities: ["Bisleri"],
            location: "Jaipur",
            timeContext: null,
            recommendedPlaybooks: ["business_opportunity"],
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
        })
        .mockResolvedValueOnce({
          ok: true,
          data: {
            playbooks: ["business_opportunity"],
            tasks: [
              {
                taskId: "t1",
                purpose: "Search",
                capability: "web_search",
                registryId: "sd.google_search",
                inputJson: JSON.stringify({ query: "Bisleri Jaipur", country: "in" }),
                dependsOn: [],
                priority: 9,
              },
            ],
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
        })
        .mockImplementationOnce(async (req) => {
          const match = req.userPrompt.match(/"recordId":\s*"([^"]+)"/);
          const realId = match?.[1] ?? "rec_1";
          return {
            ok: true,
            data: {
              summary: "Bisleri has 54 plants.",
              claims: [
                {
                  sectionKey: "keyFindings",
                  text: "Bisleri has 54 plants.",
                  state: "OBSERVED",
                  confidence: 0.8,
                  evidenceRecordIds: [realId],
                  computation: null,
                },
              ],
              opportunities: [],
              risks: [],
              unknowns: [],
            },
            meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
          };
        }),
    };

    const runner = new SessionRunner(store, llm, executor);
    const id = await runAndAwaitSession(runner, "Bisleri Jaipur", "QUICK");

    const final = await store.getSession(id);
    expect(final?.session.status).toBe("COMPLETED");
    expect(final?.session.stopReason).toBe("NO_GAPS");
  });

  it("stops session with NO_NEW_CLAIMS after two rounds without new accepted claims", async () => {
    const store = new MemoryResearchStore();
    const executor = makeMockExecutor();
    let reasonCalls = 0;
    let planCalls = 0;

    let callIndex = 0;
    const llm: LlmProvider = {
      name: "gemini",
      isEnabled: () => true,
      isConfigured: () => true,
      modelFor: () => "gemini-2.5-flash",
      getLastError: () => null,
      parseStructured: vi.fn().mockImplementation(async () => {
        callIndex++;
        if (callIndex === 1) {
          return {
            ok: true,
            data: {
              supported: true,
              outcome: "plan",
              reason: null,
              clarifyingQuestion: null,
              intent: "Bisleri Jaipur",
              entities: ["Bisleri"],
              location: "Jaipur",
              timeContext: null,
              recommendedPlaybooks: ["business_opportunity"],
            },
            meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
          };
        }
        if (callIndex === 2 || callIndex === 4) {
          planCalls++;
          return {
            ok: true,
            data: {
              playbooks: ["business_opportunity"],
              tasks: [
                {
                  taskId: `t_${planCalls}`,
                  purpose: "Search",
                  capability: "web_search",
                  registryId: "sd.google_search",
                  inputJson: JSON.stringify({ query: `Bisleri Jaipur ${planCalls}`, country: "in" }),
                  dependsOn: [],
                  priority: 9,
                },
              ],
            },
            meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
          };
        }
        reasonCalls++;
        return {
          ok: true,
          // Return no valid claims in both rounds so roundsWithoutNewClaims hits 2
          data: {
            summary: "No claims yet.",
            claims: [],
            opportunities: [],
            risks: [],
            unknowns: [`Gap round ${reasonCalls}`],
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
        };
      }),
    };

    const runner = new SessionRunner(store, llm, executor);
    const id = await runAndAwaitSession(runner, "Bisleri Jaipur", "STANDARD");

    const final = await store.getSession(id);
    // No verified claims were produced, so the run is PARTIAL (not COMPLETED).
    expect(final?.session.status).toBe("PARTIAL");
    expect(final?.session.stopReason).toBe("NO_NEW_CLAIMS");
    expect(reasonCalls).toBe(2);
  });

  it("stops session with CALL_LIMIT when maxCalls is reached before open gaps clear", async () => {
    const store = new MemoryResearchStore();
    const executor = makeMockExecutor();
    const tasks = Array.from({ length: 8 }, (_, idx) => ({
      taskId: `t_${idx + 1}`,
      purpose: `Search ${idx + 1}`,
      capability: "web_search",
      registryId: "sd.google_search",
      inputJson: JSON.stringify({ query: `Bisleri Jaipur ${idx + 1}`, country: "in" }),
      dependsOn: [],
      priority: 9,
    }));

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
            intent: "Bisleri Jaipur",
            entities: ["Bisleri"],
            location: "Jaipur",
            timeContext: null,
            recommendedPlaybooks: ["business_opportunity"],
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
        })
        .mockResolvedValueOnce({
          ok: true,
          data: {
            playbooks: ["business_opportunity"],
            tasks,
          },
          meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
        })
        .mockImplementationOnce(async (req) => {
          const match = req.userPrompt.match(/"recordId":\s*"([^"]+)"/);
          const realId = match?.[1] ?? "rec_1";
          return {
            ok: true,
            data: {
              summary: "Bisleri has 54 plants.",
              claims: [
                {
                  sectionKey: "keyFindings",
                  text: "Bisleri has 54 plants.",
                  state: "OBSERVED",
                  confidence: 0.8,
                  evidenceRecordIds: [realId],
                  computation: null,
                },
              ],
              opportunities: [],
              risks: [],
              unknowns: ["Still open gap"],
            },
            meta: { api: "gemini", credits: 0, durationMs: 5, cacheHit: false, tokensUsed: 100 },
          };
        }),
    };

    const runner = new SessionRunner(store, llm, executor);
    const id = await runAndAwaitSession(runner, "Bisleri Jaipur", "QUICK");

    const final = await store.getSession(id);
    expect(final?.session.status).toBe("COMPLETED");
    expect(final?.session.stopReason).toBe("CALL_LIMIT");
  });

  it("persists 24h cache entries in CacheStore across fresh Executor instances", async () => {
    const sharedCacheStore = new MemoryCacheStore();
    const spec = getSpec("sd.google_search");
    expect(spec).toBeDefined();

    const http1 = vi.fn().mockResolvedValue({
      data: { organic_results: [{ title: "Cached Result", link: "https://example.com", rank: 1 }] },
      status: 200,
      headers: {},
    });

    const exec1 = new Executor({
      http: { get: http1 } as unknown as AxiosInstance,
      store: new MemoryApiStore(),
      stateStore: new NoopStateStore(),
      cacheStore: sharedCacheStore,
      providerApiKeys: { scrapingdog: "k1" },
    });

    const first = await exec1.executeSpec(spec!, { query: "bisleri jaipur", country: "in" });
    expect(first.ok).toBe(true);
    expect(first.meta.cacheHit).toBe(false);
    expect(first.meta.credits).toBe(5);
    expect(http1).toHaveBeenCalledTimes(1);

    // Fresh Executor instance (empty in-memory cache Map) reading from sharedCacheStore
    const http2 = vi.fn();
    const exec2 = new Executor({
      http: { get: http2 } as unknown as AxiosInstance,
      store: new MemoryApiStore(),
      stateStore: new NoopStateStore(),
      cacheStore: sharedCacheStore,
      providerApiKeys: { scrapingdog: "k1" },
    });

    const second = await exec2.executeSpec(spec!, { query: "bisleri jaipur", country: "in" });
    expect(second.ok).toBe(true);
    expect(second.meta.cacheHit).toBe(true);
    expect(second.meta.credits).toBe(0);
    expect(http2).not.toHaveBeenCalled();
  });

  it("exposes estimate and trimmedTasks in GET /api/research/:id", async () => {
    const store = new MemoryResearchStore();
    const session = await store.createSession({
      question: "Test trimmed",
      mode: "QUICK",
      budgetCredits: 60,
    });
    await store.saveTask({
      sessionId: session.id,
      capability: "web_search",
      registryId: "sd.google_search",
      input: { query: "a" },
      dependsOn: [],
      priority: 9,
      status: "COMPLETED",
      round: 1,
    });
    await store.saveTask({
      sessionId: session.id,
      capability: "web_search",
      registryId: "sd.google_search",
      input: { query: "b" },
      dependsOn: [],
      priority: 1,
      status: "SKIPPED",
      round: 1,
      skipReason: "BUDGET_TRIMMED",
    });

    const llm = new OpenAILlmProvider({ apiKey: "" });
    const runner = new SessionRunner(store, llm, makeMockExecutor());
    const executor = makeMockExecutor();
    const scrapingdogClient = new ScrapingdogClient({ apiKey: "" });
    const app = createApp({ runner, executor, scrapingdogClient });

    const res = await inject(app, {
      method: "GET",
      url: `/api/research/${session.id}`,
    });
    expect(res.status).toBe(200);
    const body = res.json<{
      estimate: {
        totalTasks: number;
        keptCount: number;
        trimmedCount: number;
        trimmedTasks: Array<{ skipReason: string | null }>;
      };
    }>();
    expect(body.estimate.totalTasks).toBe(2);
    expect(body.estimate.keptCount).toBe(1);
    expect(body.estimate.trimmedCount).toBe(1);
    expect(body.estimate.trimmedTasks).toHaveLength(1);
    expect(body.estimate.trimmedTasks[0].skipReason).toBe("BUDGET_TRIMMED");
  });
});
