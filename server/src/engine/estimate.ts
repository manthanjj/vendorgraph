import type { ValidatedPlanTask } from "./plan.js";

export interface EstimateResult {
  keptTasks: ValidatedPlanTask[];
  trimmedTasks: ValidatedPlanTask[];
  totalEstimatedCredits: number;
  rawEstimatedCredits: number;
}

export function estimateAndTrimTasks(
  tasks: ValidatedPlanTask[],
  budgetCredits: number,
  maxCalls = Infinity,
): EstimateResult {
  const rawEstimatedCredits = tasks.reduce(
    (sum, t) => sum + t.estimatedCredits,
    0,
  );
  const byPriority = [...tasks].sort((a, b) => b.priority - a.priority);
  const keptTasks: ValidatedPlanTask[] = [];
  const trimmedTasks: ValidatedPlanTask[] = [];
  let totalEstimatedCredits = 0;

  for (const task of byPriority) {
    const withinCredits =
      totalEstimatedCredits + task.estimatedCredits <= budgetCredits;
    const withinCalls = keptTasks.length < maxCalls;
    if (withinCredits && withinCalls) {
      keptTasks.push(task);
      totalEstimatedCredits += task.estimatedCredits;
    } else {
      trimmedTasks.push(task);
    }
  }

  return {
    keptTasks,
    trimmedTasks,
    totalEstimatedCredits,
    rawEstimatedCredits,
  };
}
