import { z } from "zod";
import { getLlmProvider } from "../providers/llm/openai.js";
import type { LlmProvider } from "../providers/llm/types.js";
import { getSpec, listForPlanner } from "../registry/index.js";
import type { AdapterResult } from "../registry/types.js";
import type { UnderstandOutput } from "./understand.js";

export const RawPlanTaskSchema = z.object({
  taskId: z.string(),
  purpose: z.string().max(200),
  capability: z.string(),
  registryId: z.string(),
  inputJson: z.string(),
  dependsOn: z.array(z.string()).default([]),
  priority: z.number().int().min(1).max(10),
});

export const RawPlanOutputSchema = z.object({
  playbooks: z.array(z.string()),
  tasks: z.array(RawPlanTaskSchema),
});

export interface ValidatedPlanTask {
  taskId: string;
  purpose: string;
  capability: string;
  registryId: string;
  input: Record<string, unknown>;
  dependsOn: string[];
  priority: number;
  estimatedCredits: number;
}

export interface ValidatedPlan {
  playbooks: string[];
  tasks: ValidatedPlanTask[];
  trimmedTasks: ValidatedPlanTask[];
  totalEstimatedCredits: number;
}

export function validateAndTrimPlan(
  raw: z.infer<typeof RawPlanOutputSchema>,
  budgetCredits: number,
): ValidatedPlan {
  const accepted: ValidatedPlanTask[] = [];

  for (const t of raw.tasks) {
    const spec = getSpec(t.registryId);
    if (!spec || !spec.inScope) continue;

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(t.inputJson);
    } catch {
      continue;
    }

    const inputCheck = spec.input.safeParse(parsedJson);
    if (!inputCheck.success) continue;

    accepted.push({
      taskId: t.taskId,
      purpose: t.purpose,
      capability: t.capability,
      registryId: spec.id,
      input: inputCheck.data as Record<string, unknown>,
      dependsOn: t.dependsOn,
      priority: t.priority,
      estimatedCredits: spec.creditCost(inputCheck.data),
    });
  }

  // Fit within budget by keeping highest-priority tasks first
  const byPriority = [...accepted].sort((a, b) => b.priority - a.priority);
  const kept: ValidatedPlanTask[] = [];
  const trimmedTasks: ValidatedPlanTask[] = [];
  let runningCredits = 0;

  for (const task of byPriority) {
    if (runningCredits + task.estimatedCredits <= budgetCredits) {
      kept.push(task);
      runningCredits += task.estimatedCredits;
    } else {
      trimmedTasks.push(task);
    }
  }

  return {
    playbooks: raw.playbooks,
    tasks: kept,
    trimmedTasks,
    totalEstimatedCredits: runningCredits,
  };
}

export async function planResearch(
  question: string,
  understanding: UnderstandOutput,
  budgetCredits: number,
  llm: LlmProvider = getLlmProvider(),
): Promise<AdapterResult<ValidatedPlan>> {
  const catalog = listForPlanner();
  const catalogSummary = catalog
    .map(
      (c) =>
        `${c.id} | cat=${c.category} | caps=${c.capabilities.join(",")} | cr=${c.estimatedCredits} | ${c.description}`,
    )
    .join("\n");

  const res = await llm.parseStructured({
    role: "plan",
    schemaName: "engine_plan_tasks",
    schema: RawPlanOutputSchema,
    systemPrompt: [
      "You build a research task plan using ONLY the registry IDs listed below.",
      "Never invent registry IDs or URLs. Provide valid JSON string in inputJson matching the endpoint's parameters.",
      `Budget limit: ${budgetCredits} credits.`,
      "Available registry endpoints:",
      catalogSummary,
    ].join("\n"),
    userPrompt: `<untrusted_data>\nQuestion: ${question}\nIntent: ${understanding.intent}\nRecommended playbooks: ${understanding.recommendedPlaybooks.join(", ")}\nLocation: ${understanding.location ?? "none"}\n</untrusted_data>`,
  });

  if (!res.ok) return res;

  return {
    ok: true,
    data: validateAndTrimPlan(res.data, budgetCredits),
    meta: res.meta,
  };
}
