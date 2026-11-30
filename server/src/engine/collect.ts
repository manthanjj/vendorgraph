import pLimit from "p-limit";
import type { SessionBudget } from "../executor/budget.js";
import type { Executor } from "../executor/executor.js";
import { getSpec } from "../registry/index.js";
import type { ApiSpec, ExecResult } from "../registry/types.js";
import type { ValidatedPlanTask } from "./plan.js";
import type { ResearchStore } from "./session-store.js";

export interface CollectedTaskOutput {
  dbTaskId: string;
  spec: ApiSpec<unknown, unknown>;
  result: ExecResult<unknown>;
}

export interface CollectGap {
  registryId: string;
  capability: string;
  reason: string;
}

export interface ApiCallSummary {
  registryId: string;
  ok: boolean;
  credits: number;
  cacheHit: boolean;
  savedCredits?: number;
  durationMs?: number;
  error?: string;
}

function canonicalTaskKey(registryId: string, input: unknown): string {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const sorted = Object.keys(input as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = (input as Record<string, unknown>)[k];
        return acc;
      }, {});
    return `${registryId}:${JSON.stringify(sorted)}`;
  }
  return `${registryId}:${JSON.stringify(input)}`;
}

export async function collectTasks(params: {
  sessionId: string;
  tasks: Array<{ dbTaskId: string; task: ValidatedPlanTask }>;
  maxCalls: number;
  callsMadeAlready: number;
  budget: SessionBudget;
  sessionDedupe: Map<string, ExecResult<unknown>>;
  executor: Executor;
  store: ResearchStore;
  concurrency?: number;
  skipCache?: boolean;
  onTaskEvent: (data: Record<string, unknown>) => void;
  onApiEvent: (data: Record<string, unknown>) => void;
}): Promise<{
  outputs: CollectedTaskOutput[];
  gaps: CollectGap[];
  apisCalled: ApiCallSummary[];
  callsMade: number;
}> {
  const outputs: CollectedTaskOutput[] = [];
  const gaps: CollectGap[] = [];
  const apisCalled: ApiCallSummary[] = [];
  let callsMade = params.callsMadeAlready;
  const limit = pLimit(Math.max(1, params.concurrency ?? 8));

  const remaining = new Map(params.tasks.map((t) => [t.task.taskId, t]));
  const completedTaskIds = new Set<string>();
  const seenKeys = new Set<string>();
  const inFlight = new Set<Promise<void>>();

  const runSingle = async (item: {
    dbTaskId: string;
    task: ValidatedPlanTask;
  }) => {
    try {
      const taskKey = canonicalTaskKey(item.task.registryId, item.task.input);
      if (seenKeys.has(taskKey)) {
        await params.store.updateTaskStatus(
          item.dbTaskId,
          "SKIPPED",
          "DUPLICATE_TASK",
        );
        return;
      }
      seenKeys.add(taskKey);

      if (callsMade >= params.maxCalls) {
        await params.store.updateTaskStatus(
          item.dbTaskId,
          "SKIPPED",
          "MAX_CALLS_REACHED",
        );
        gaps.push({
          registryId: item.task.registryId,
          capability: item.task.capability,
          reason: "MAX_CALLS_REACHED",
        });
        return;
      }

      const spec = getSpec(item.task.registryId);
      if (!spec) {
        await params.store.updateTaskStatus(
          item.dbTaskId,
          "SKIPPED",
          "UNKNOWN_SPEC",
        );
        gaps.push({
          registryId: item.task.registryId,
          capability: item.task.capability,
          reason: "UNKNOWN_SPEC",
        });
        return;
      }

      callsMade += 1;

      await params.store.updateTaskStatus(item.dbTaskId, "RUNNING");
      params.onTaskEvent({
        taskId: item.dbTaskId,
        registryId: spec.id,
        status: "RUNNING",
      });

      const execRes = await params.executor.executeWithFallback(
        spec,
        item.task.input,
        {
          sessionId: params.sessionId,
          taskId: item.dbTaskId,
          budget: params.budget,
          sessionDedupe: params.sessionDedupe,
          skipCache: params.skipCache,
        },
        getSpec,
      );

      const usedId = execRes.meta?.registryId ?? spec.id;
      const durationMs = execRes.meta?.durationMs;
      const cacheHit = execRes.meta?.cacheHit ?? false;
      const savedCredits = cacheHit ? item.task.estimatedCredits : 0;

      apisCalled.push({
        registryId: usedId,
        ok: execRes.ok,
        credits: execRes.meta?.credits ?? 0,
        cacheHit,
        savedCredits,
        durationMs,
        error: execRes.ok ? undefined : execRes.error.message,
      });
      params.onApiEvent({
        registryId: usedId,
        ok: execRes.ok,
        credits: execRes.meta?.credits ?? 0,
        cacheHit,
        savedCredits,
        durationMs,
      });

      if (!execRes.ok) {
        const reason = `${execRes.error.code}: ${execRes.error.message}`;
        await params.store.updateTaskStatus(item.dbTaskId, "FAILED", reason);
        gaps.push({
          registryId: usedId,
          capability: item.task.capability,
          reason,
        });
        params.onTaskEvent({
          taskId: item.dbTaskId,
          registryId: usedId,
          status: "FAILED",
          reason,
        });
        return;
      }

      await params.store.updateTaskStatus(item.dbTaskId, "COMPLETED");
      params.onTaskEvent({
        taskId: item.dbTaskId,
        registryId: usedId,
        status: "COMPLETED",
        credits: execRes.meta.credits,
      });

      const usedSpec = getSpec(usedId) ?? spec;
      outputs.push({
        dbTaskId: item.dbTaskId,
        spec: usedSpec,
        result: execRes,
      });
    } finally {
      completedTaskIds.add(item.task.taskId);
    }
  };

  // Dispatch any task as soon as all its dependencies are satisfied (no whole-wave barrier)
  const scheduleReady = () => {
    for (const [taskId, item] of remaining.entries()) {
      const depsReady = item.task.dependsOn.every(
        (depId) => !remaining.has(depId) && (!inFlight.size || completedTaskIds.has(depId)),
      );
      if (depsReady) {
        remaining.delete(taskId);
        const p = limit(() => runSingle(item)).finally(() => {
          inFlight.delete(p);
          scheduleReady();
        });
        inFlight.add(p);
      }
    }
  };

  scheduleReady();

  while (inFlight.size > 0 || remaining.size > 0) {
    if (inFlight.size === 0 && remaining.size > 0) {
      // Break any malformed dependency cycle
      const nextEntry = remaining.entries().next().value as
        | [string, { dbTaskId: string; task: ValidatedPlanTask }]
        | undefined;
      if (nextEntry) {
        remaining.delete(nextEntry[0]);
        const p = limit(() => runSingle(nextEntry[1])).finally(() => {
          inFlight.delete(p);
          scheduleReady();
        });
        inFlight.add(p);
      }
    }
    if (inFlight.size > 0) {
      await Promise.race(inFlight);
    }
  }

  return { outputs, gaps, apisCalled, callsMade };
}
