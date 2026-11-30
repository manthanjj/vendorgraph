import { AxiosError, type AxiosInstance, type AxiosResponse } from "axios";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { parseEnv } from "../src/config/env.js";
import { SessionBudget } from "../src/executor/budget.js";
import { CircuitBreakerRegistry } from "../src/executor/circuit-breaker.js";
import { Executor } from "../src/executor/executor.js";
import type {
  ApiRequestLogInput,
  ApiRequestStore,
  IntegrationStateStore,
  IntegrationStateUpdate,
} from "../src/executor/stores.js";
import { OpenAILlmProvider } from "../src/providers/llm/openai.js";
import type { ApiSpec, ExecResult } from "../src/registry/types.js";

class MemoryApiStore implements ApiRequestStore {
  readonly entries: ApiRequestLogInput[] = [];
  async record(entry: ApiRequestLogInput): Promise<string> {
    this.entries.push(entry);
    return `req_${this.entries.length}`;
  }
}

class MemoryStateStore implements IntegrationStateStore {
  readonly updates: IntegrationStateUpdate[] = [];
  async recordOutcome(update: IntegrationStateUpdate): Promise<void> {
    this.updates.push(update);
  }
}

function makeSpec(overrides: Partial<ApiSpec<{ q: string }, { ok: boolean }>> = {}): ApiSpec<{ q: string }, { ok: boolean }> {
  return {
    id: "sd.test_search",
    name: "Test Search",
    provider: "scrapingdog",
    category: "search",
    capabilities: ["web_search"],
    description: "Test spec",
    docsUrl: "https://docs.scrapingdog.com",
    checkedAt: "2026-11-30",
    method: "GET",
    endpoint: "/google",
    auth: "query_api_key",
    input: z.object({ q: z.string().min(1) }),
    sampleInput: { q: "test" },
    creditCost: () => 5,
    output: z.object({ ok: z.boolean() }),
    normalize: () => [],
    timeoutMs: 30_000,
    maxRetries: 0,
    inScope: true,
    ...overrides,
  };
}

function makeHttpError(status: number, message = "Upstream error"): AxiosError {
  const err = new AxiosError(message);
  err.response = {
    data: { error: message },
    status,
    statusText: "ERR",
    headers: {},
    config: {} as AxiosResponse["config"],
  };
  return err;
}

describe("Executor (breaker, fallback, dedupe, budget, LLM env)", () => {
  it("opens circuit breaker after 5 failures and transitions to HALF_OPEN after 60s", async () => {
    let nowMs = 1_000_000;
    const breaker = new CircuitBreakerRegistry(5, 60_000, () => nowMs);
    const store = new MemoryApiStore();
    const stateStore = new MemoryStateStore();
    const reqMock = vi.fn().mockRejectedValue(makeHttpError(500, "Server error"));

    const executor = new Executor({
      http: { request: reqMock } as unknown as AxiosInstance,
      store,
      stateStore,
      breaker,
      sleep: async () => {},
      now: () => nowMs,
      providerApiKeys: { scrapingdog: "k1" },
    });

    const spec = makeSpec({ maxRetries: 0 });

    for (let i = 0; i < 5; i++) {
      const r = await executor.executeSpec(spec, { q: `q${i}` }, { skipCache: true });
      expect(r.ok).toBe(false);
    }
    expect(breaker.getState(spec.id).state).toBe("OPEN");
    expect(reqMock).toHaveBeenCalledTimes(5);

    // 6th call should be blocked immediately by breaker without calling HTTP
    const blocked = await executor.executeSpec(spec, { q: "blocked" });
    expect(blocked.ok).toBe(false);
    expect(reqMock).toHaveBeenCalledTimes(5);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("BREAKER_OPEN");
      expect(blocked.error.errorType).toBe("breaker_open");
    }

    // Advance 60s -> HALF_OPEN -> succeeds -> CLOSED
    nowMs += 60_000;
    expect(breaker.getState(spec.id).state).toBe("HALF_OPEN");
    reqMock.mockResolvedValueOnce({
      data: { ok: true },
      status: 200,
      statusText: "OK",
      headers: {},
      config: {} as AxiosResponse["config"],
    });
    const recovered = await executor.executeSpec(spec, { q: "probe" });
    expect(recovered.ok).toBe(true);
    expect(breaker.getState(spec.id).state).toBe("CLOSED");
  });

  it("falls back to secondary spec when primary fails", async () => {
    const store = new MemoryApiStore();
    const stateStore = new MemoryStateStore();
    const reqMock = vi
      .fn()
      .mockRejectedValueOnce(makeHttpError(503, "Primary down"))
      .mockResolvedValueOnce({
        data: { ok: true },
        status: 200,
        statusText: "OK",
        headers: {},
        config: {} as AxiosResponse["config"],
      });

    const executor = new Executor({
      http: { request: reqMock } as unknown as AxiosInstance,
      store,
      stateStore,
      sleep: async () => {},
      providerApiKeys: { scrapingdog: "k1" },
    });

    const primary = makeSpec({
      id: "sd.google_search",
      fallbacks: ["sd.bing_search"],
    });
    const secondary = makeSpec({
      id: "sd.bing_search",
      endpoint: "/bing",
    });

    const res = await executor.executeWithFallback(
      primary,
      { q: "bisleri" },
      { sessionId: "sess_1", taskId: "task_1" },
      (id) => (id === secondary.id ? secondary : undefined),
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.meta.registryId).toBe("sd.bing_search");
      expect(res.meta.fallbackFrom).toBe("sd.google_search");
    }
    expect(store.entries[0]?.errorType).toBe("http_5xx");
    expect(store.entries[1]?.taskId).toBe("task_1");
  });

  it("deduplicates identical calls within a session", async () => {
    const reqMock = vi.fn().mockResolvedValue({
      data: { ok: true },
      status: 200,
      statusText: "OK",
      headers: {},
      config: {} as AxiosResponse["config"],
    });

    const executor = new Executor({
      http: { request: reqMock } as unknown as AxiosInstance,
      store: new MemoryApiStore(),
      stateStore: new MemoryStateStore(),
      providerApiKeys: { scrapingdog: "k1" },
    });

    const spec = makeSpec();
    const sessionDedupe = new Map<string, ExecResult<unknown>>();

    const first = await executor.executeSpec(
      spec,
      { q: "jaipur" },
      { sessionDedupe, skipCache: true },
    );
    const second = await executor.executeSpec(
      spec,
      { q: "jaipur" },
      { sessionDedupe, skipCache: true },
    );

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(reqMock).toHaveBeenCalledTimes(1);
  });

  it("refuses calls when SessionBudget is exceeded and refunds on failed calls", async () => {
    const reqMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: { ok: true },
        status: 200,
        statusText: "OK",
        headers: {},
        config: {} as AxiosResponse["config"],
      })
      .mockRejectedValueOnce(makeHttpError(500, "Boom"));

    const store = new MemoryApiStore();
    const executor = new Executor({
      http: { request: reqMock } as unknown as AxiosInstance,
      store,
      stateStore: new MemoryStateStore(),
      sleep: async () => {},
      providerApiKeys: { scrapingdog: "k1" },
    });

    const budget = new SessionBudget(6);
    const spec = makeSpec({ creditCost: () => 5 });

    // 1st succeeds: uses 5/6
    const first = await executor.executeSpec(spec, { q: "one" }, { budget });
    expect(first.ok).toBe(true);
    expect(budget.remaining()).toBe(1);

    // 2nd refused by budget (needs 5, remaining 1)
    const refused = await executor.executeSpec(spec, { q: "two" }, { budget });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.error.code).toBe("BUDGET_EXCEEDED");
      expect(refused.error.errorType).toBe("budget");
    }
    expect(reqMock).toHaveBeenCalledTimes(1);

    // Failed call refunds reserved credits
    const budget2 = new SessionBudget(10);
    const failed = await executor.executeSpec(spec, { q: "fail" }, { budget: budget2 });
    expect(failed.ok).toBe(false);
    expect(budget2.used()).toBe(0);
  });

  it("defaults LLM_MODEL_* env vars to existing OPENAI_MODEL_* values when LLM_PROVIDER=openai", () => {
    const env = parseEnv({
      LLM_PROVIDER: "openai",
      OPENAI_API_KEY: "sk-test",
      OPENAI_MODEL_CLASSIFY: "custom-classify",
      OPENAI_MODEL_EXPLAIN: "custom-explain",
    });
    expect(env.LLM_MODEL_EXTRACT).toBe("custom-classify");
    expect(env.LLM_MODEL_PLAN).toBe("custom-explain");
    expect(env.LLM_MODEL_REPORT).toBe("custom-explain");

    const provider = new OpenAILlmProvider({
      apiKey: "sk-test",
      classifyModel: env.OPENAI_MODEL_CLASSIFY,
      explainModel: env.OPENAI_MODEL_EXPLAIN,
      planModel: env.LLM_MODEL_PLAN,
      extractModel: env.LLM_MODEL_EXTRACT,
      reportModel: env.LLM_MODEL_REPORT,
    });
    expect(provider.modelFor("extract")).toBe("custom-classify");
    expect(provider.modelFor("plan")).toBe("custom-explain");
    expect(provider.modelFor("report")).toBe("custom-explain");
  });
});
