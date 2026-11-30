import type { AxiosInstance } from "axios";
import { describe, expect, it, vi } from "vitest";
import { collectTasks } from "../src/engine/collect.js";
import type { ValidatedPlanTask } from "../src/engine/plan.js";
import { MemoryResearchStore } from "../src/engine/session-store.js";
import { SessionBudget } from "../src/executor/budget.js";
import { Executor } from "../src/executor/executor.js";
import {
  type ApiRequestLogInput,
  type ApiRequestStore,
  type IntegrationStateStore,
  MemoryCacheStore,
} from "../src/executor/stores.js";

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
  query: string,
  dependsOn: string[] = [],
): ValidatedPlanTask {
  return {
    taskId,
    purpose: `Search ${query}`,
    capability: "web_search",
    registryId: "sd.google_search",
    input: { query, country: "in" },
    dependsOn,
    priority: 9,
    estimatedCredits: 5,
  };
}

describe("Pipeline concurrency, DAG ordering, and duplicate task prevention", () => {
  it("runs independent tasks concurrently and respects dependsOn waves", async () => {
    const order: string[] = [];
    const getMock = vi.fn().mockImplementation(async (_url: string, opts: { params: { query: string } }) => {
      order.push(`start:${opts.params.query}`);
      await new Promise((r) => setTimeout(r, 35));
      order.push(`end:${opts.params.query}`);
      return {
        data: {
          organic_results: [
            { title: opts.params.query, link: "https://example.com", rank: 1 },
          ],
        },
        status: 200,
        headers: {},
      };
    });

    const executor = new Executor({
      http: { get: getMock } as unknown as AxiosInstance,
      store: new MemoryApiStore(),
      stateStore: new NoopStateStore(),
      cacheStore: new MemoryCacheStore(),
      providerApiKeys: { scrapingdog: "k1" },
    });

    const store = new MemoryResearchStore();
    const session = await store.createSession({
      question: "Test parallel",
      mode: "QUICK",
      budgetCredits: 60,
    });

    const t1 = makeTask("t1", "alpha");
    const t2 = makeTask("t2", "beta");
    const t3 = makeTask("t3", "gamma");
    const t4 = makeTask("t4", "dependent", ["t1", "t2"]);

    const saved = await Promise.all(
      [t1, t2, t3, t4].map(async (task) => ({
        dbTaskId: (
          await store.saveTask({
            sessionId: session.id,
            capability: task.capability,
            registryId: task.registryId,
            input: task.input,
            dependsOn: task.dependsOn,
            priority: task.priority,
            status: "PENDING",
            round: 1,
          })
        ).id,
        task,
      })),
    );

    const startMs = Date.now();
    const res = await collectTasks({
      sessionId: session.id,
      tasks: saved,
      maxCalls: 8,
      callsMadeAlready: 0,
      budget: new SessionBudget(60),
      sessionDedupe: new Map(),
      executor,
      store,
      concurrency: 3,
      onTaskEvent: () => {},
      onApiEvent: () => {},
    });
    const elapsedMs = Date.now() - startMs;

    expect(res.outputs).toHaveLength(4);
    expect(res.callsMade).toBe(4);
    // Wave 1 (3 tasks * 35ms in parallel) + Wave 2 (1 task * 35ms) < 120ms (sequential would be >= 140ms)
    expect(elapsedMs).toBeLessThan(130);
    // t4 must start after t1 and t2 finish
    const idxT4Start = order.indexOf("start:dependent");
    expect(idxT4Start).toBeGreaterThan(order.indexOf("end:alpha"));
    expect(idxT4Start).toBeGreaterThan(order.indexOf("end:beta"));
  });

  it("skips duplicate equivalent tasks in the same batch with DUPLICATE_TASK", async () => {
    const getMock = vi.fn().mockResolvedValue({
      data: {
        organic_results: [{ title: "Bisleri", link: "https://bisleri.com", rank: 1 }],
      },
      status: 200,
      headers: {},
    });

    const executor = new Executor({
      http: { get: getMock } as unknown as AxiosInstance,
      store: new MemoryApiStore(),
      stateStore: new NoopStateStore(),
      cacheStore: new MemoryCacheStore(),
      providerApiKeys: { scrapingdog: "k1" },
    });

    const store = new MemoryResearchStore();
    const session = await store.createSession({
      question: "Test dedupe",
      mode: "QUICK",
      budgetCredits: 60,
    });

    const t1 = makeTask("t1", "bisleri jaipur");
    const t2 = makeTask("t2", "bisleri jaipur");
    const saved = await Promise.all(
      [t1, t2].map(async (task) => ({
        dbTaskId: (
          await store.saveTask({
            sessionId: session.id,
            capability: task.capability,
            registryId: task.registryId,
            input: task.input,
            dependsOn: task.dependsOn,
            priority: task.priority,
            status: "PENDING",
            round: 1,
          })
        ).id,
        task,
      })),
    );

    const res = await collectTasks({
      sessionId: session.id,
      tasks: saved,
      maxCalls: 8,
      callsMadeAlready: 0,
      budget: new SessionBudget(60),
      sessionDedupe: new Map(),
      executor,
      store,
      onTaskEvent: () => {},
      onApiEvent: () => {},
    });

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(res.callsMade).toBe(1);
    expect(res.outputs).toHaveLength(1);
    const detail = await store.getSession(session.id);
    const skipped = detail?.tasks.find((t) => t.status === "SKIPPED");
    expect(skipped?.skipReason).toBe("DUPLICATE_TASK");
  });
});
