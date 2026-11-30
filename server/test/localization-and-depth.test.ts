import { describe, expect, it, vi } from "vitest";
import { collectTasks } from "../src/engine/collect.js";
import {
  enrichPlaceQuery,
  isOutOfPlaceRecord,
  localizeTaskInput,
} from "../src/engine/localize.js";
import { MODE_LIMITS } from "../src/engine/modes.js";
import type { NormalizedCollectedRecord } from "../src/engine/normalize.js";
import { validateAndTrimPlan } from "../src/engine/plan.js";
import { MemoryResearchStore } from "../src/engine/session-store.js";
import { SessionBudget } from "../src/executor/budget.js";
import type { Executor } from "../src/executor/executor.js";

function makeRecord(
  partial: Partial<NormalizedCollectedRecord>,
): NormalizedCollectedRecord {
  return {
    recordId: partial.recordId ?? "rec_1",
    kind: partial.kind ?? "WEB_RESULT",
    url: partial.url ?? "https://example.in/gyms",
    title: partial.title ?? "Dausa Fitness",
    retrievedAt: partial.retrievedAt ?? new Date().toISOString(),
    data: partial.data ?? {},
  };
}

describe("localization helpers", () => {
  it("enriches place queries with location and known Indian state", () => {
    expect(enrichPlaceQuery("gyms in Dausa", "Dausa")).toBe(
      "gyms in Dausa Rajasthan",
    );
    expect(enrichPlaceQuery("best gyms", "Jaipur, India")).toBe(
      "best gyms jaipur india Rajasthan",
    );
  });

  it("localizes Google, Bing, Trends, and YouTube inputs for India", () => {
    const maps = localizeTaskInput(
      "sd.google_maps_search",
      { query: "gyms in Dausa" },
      "Dausa",
    );
    expect(maps.country).toBe("in");
    expect(maps.domain).toBe("google.co.in");
    expect(maps.query).toBe("gyms in Dausa Rajasthan");

    const bing = localizeTaskInput("sd.bing_search", { query: "gyms Dausa" });
    expect(bing.cc).toBe("in");

    const trends = localizeTaskInput("sd.google_trends", {
      query: "gym membership",
    });
    expect(trends.geo).toBe("IN");

    const yt = localizeTaskInput("sd.youtube_search", {
      search_query: "gym dausa",
    });
    expect(yt.country).toBe("in");
    expect(yt.search_query).toBe("gym dausa Rajasthan");
  });

  it("filters out US/UK/foreign records when query is Indian", () => {
    expect(
      isOutOfPlaceRecord(
        makeRecord({
          url: "https://yelp.com/biz/iron-gym-austin",
          title: "Iron Gym - Austin, TX 78701",
        }),
        "gyms in Dausa",
        "Dausa",
      ),
    ).toBe(true);

    expect(
      isOutOfPlaceRecord(
        makeRecord({
          url: "https://puregym.co.uk/gyms/london",
          title: "PureGym London",
        }),
        "gyms in Dausa",
      ),
    ).toBe(true);

    expect(
      isOutOfPlaceRecord(
        makeRecord({
          url: "https://justdial.com/Dausa/Gyms",
          title: "Top Gyms in Dausa, Rajasthan",
          data: { address: "Agra Road, Dausa, Rajasthan 303303" },
        }),
        "gyms in Dausa",
        "Dausa",
      ),
    ).toBe(false);
  });
});

describe("plan deduplication and mode depth enforcement", () => {
  const understanding = {
    intent: "local_market",
    entities: ["gyms"],
    location: "Dausa",
    timeRange: undefined,
    language: "en",
  };

  it("deduplicates identical tasks before budget trimming", () => {
    const raw = {
      playbooks: ["local_market"],
      tasks: [
        {
          taskId: "t1",
          purpose: "Search maps",
          capability: "maps_search",
          registryId: "sd.google_maps_search",
          inputJson: JSON.stringify({ query: "gyms in Dausa" }),
          dependsOn: [],
          priority: 9,
        },
        {
          taskId: "t2",
          purpose: "Duplicate maps",
          capability: "maps_search",
          registryId: "sd.google_maps_search",
          inputJson: JSON.stringify({ query: "gyms in Dausa" }),
          dependsOn: [],
          priority: 8,
        },
      ],
    };

    const plan = validateAndTrimPlan(
      raw,
      MODE_LIMITS.QUICK.credits,
      MODE_LIMITS.QUICK.maxCalls,
      { mode: "QUICK", question: "gyms in Dausa", understanding },
    );

    const mapTasks = plan.tasks.filter(
      (t) => t.registryId === "sd.google_maps_search",
    );
    expect(mapTasks.length).toBe(1);
  });

  it("fills QUICK, STANDARD, and DEEP plans to distinct capability and call counts", () => {
    const minimalRaw = {
      playbooks: ["local_market"],
      tasks: [
        {
          taskId: "t1",
          purpose: "Maps",
          capability: "maps_search",
          registryId: "sd.google_maps_search",
          inputJson: JSON.stringify({ query: "gyms in Dausa" }),
          dependsOn: [],
          priority: 10,
        },
      ],
    };

    const quick = validateAndTrimPlan(
      minimalRaw,
      MODE_LIMITS.QUICK.credits,
      MODE_LIMITS.QUICK.maxCalls,
      { mode: "QUICK", question: "gyms in Dausa", understanding },
    );
    const standard = validateAndTrimPlan(
      minimalRaw,
      MODE_LIMITS.STANDARD.credits,
      MODE_LIMITS.STANDARD.maxCalls,
      { mode: "STANDARD", question: "gyms in Dausa", understanding },
    );
    const deep = validateAndTrimPlan(
      minimalRaw,
      MODE_LIMITS.DEEP.credits,
      MODE_LIMITS.DEEP.maxCalls,
      { mode: "DEEP", question: "gyms in Dausa", understanding },
    );

    const capCount = (tasks: typeof quick.tasks) =>
      new Set(tasks.map((t) => t.registryId)).size;

    expect(capCount(quick.tasks)).toBeGreaterThanOrEqual(
      MODE_LIMITS.QUICK.minCapabilities,
    );
    expect(capCount(standard.tasks)).toBeGreaterThanOrEqual(
      MODE_LIMITS.STANDARD.minCapabilities,
    );
    expect(capCount(deep.tasks)).toBeGreaterThanOrEqual(
      MODE_LIMITS.DEEP.minCapabilities,
    );

    expect(deep.tasks.length).toBeGreaterThan(standard.tasks.length);
    expect(standard.tasks.length).toBeGreaterThan(quick.tasks.length);
  });
});

describe("collectTasks immediate dependency dispatch & batch saveTasks", () => {
  it("dispatches dependent tasks immediately when dependency completes without waiting for unrelated slow tasks", async () => {
    const store = new MemoryResearchStore();
    const session = await store.createSession({
      question: "gyms in Dausa",
      mode: "QUICK",
      budgetCredits: 60,
    });

    const events: string[] = [];
    let releaseSlow!: () => void;
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });

    const executor = {
      executeWithFallback: vi.fn(async (spec: { id: string }, input: { tag?: string }) => {
        const tag = input.tag ?? "unknown";
        events.push(`start:${tag}`);
        if (tag === "slow") {
          await slowGate;
        }
        events.push(`end:${tag}`);
        return {
          ok: true,
          data: { tag },
          meta: {
            api: spec.id,
            credits: 5,
            durationMs: 10,
            cacheHit: false,
          },
        };
      }),
    } as unknown as Executor;

    const saved = await store.saveTasks([
      {
        sessionId: session.id,
        capability: "web_search",
        registryId: "sd.google_search_light",
        input: { tag: "slow" },
        dependsOn: [],
        priority: 9,
        status: "PENDING",
        round: 1,
      },
      {
        sessionId: session.id,
        capability: "maps_search",
        registryId: "sd.google_maps_search",
        input: { tag: "fast_parent" },
        dependsOn: [],
        priority: 9,
        status: "PENDING",
        round: 1,
      },
      {
        sessionId: session.id,
        capability: "maps_reviews",
        registryId: "sd.google_maps_reviews",
        input: { tag: "child" },
        dependsOn: ["t_fast"],
        priority: 8,
        status: "PENDING",
        round: 1,
      },
    ]);
    expect(saved).toHaveLength(3);

    const collectPromise = collectTasks({
      sessionId: session.id,
      tasks: [
        {
          dbTaskId: saved[0]!.id,
          task: {
            taskId: "t_slow",
            purpose: "Slow task",
            capability: "web_search",
            registryId: "sd.google_search_light",
            input: { tag: "slow" },
            dependsOn: [],
            priority: 9,
            estimatedCredits: 5,
          },
        },
        {
          dbTaskId: saved[1]!.id,
          task: {
            taskId: "t_fast",
            purpose: "Fast parent",
            capability: "maps_search",
            registryId: "sd.google_maps_search",
            input: { tag: "fast_parent" },
            dependsOn: [],
            priority: 9,
            estimatedCredits: 5,
          },
        },
        {
          dbTaskId: saved[2]!.id,
          task: {
            taskId: "t_child",
            purpose: "Child task",
            capability: "maps_reviews",
            registryId: "sd.google_maps_reviews",
            input: { tag: "child" },
            dependsOn: ["t_fast"],
            priority: 8,
            estimatedCredits: 5,
          },
        },
      ],
      maxCalls: 8,
      callsMadeAlready: 0,
      concurrency: 8,
      skipCache: true,
      budget: new SessionBudget(60),
      sessionDedupe: new Map(),
      executor,
      store,
      onTaskEvent: () => {},
      onApiEvent: () => {},
    });

    // Wait a few microtasks for fast_parent and child to finish while slow is still gated
    await new Promise((r) => setTimeout(r, 30));
    expect(events).toContain("start:child");
    expect(events).toContain("end:child");
    expect(events).not.toContain("end:slow");

    releaseSlow();
    const res = await collectPromise;
    expect(res.callsMade).toBe(3);
    expect(
      (executor.executeWithFallback as ReturnType<typeof vi.fn>).mock.calls[0]?.[2],
    ).toMatchObject({
      skipCache: true,
    });
  });
});
