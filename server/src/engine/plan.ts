import type { ResearchMode } from "@vendorgraph/shared";
import { z } from "zod";
import { getLlmProvider } from "../providers/llm/factory.js";
import type { LlmProvider } from "../providers/llm/types.js";
import { getSpec, listForPlanner } from "../registry/index.js";
import type { AdapterResult } from "../registry/types.js";
import { estimateAndTrimTasks } from "./estimate.js";
import { enrichPlaceQuery, localizeTaskInput } from "./localize.js";
import { MODE_LIMITS } from "./modes.js";
import type { UnderstandOutput } from "./understand.js";

export const RawPlanTaskSchema = z.object({
  taskId: z.string(),
  purpose: z.string().max(200),
  capability: z.string(),
  registryId: z.string(),
  inputJson: z.string(),
  dependsOn: z.array(z.string()),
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
  rawEstimatedCredits: number;
}

function canonicalTaskSignature(registryId: string, input: Record<string, unknown>): string {
  const sorted = Object.keys(input)
    .sort()
    .reduce<Record<string, unknown>>((acc, k) => {
      acc[k] = input[k];
      return acc;
    }, {});
  return `${registryId}:${JSON.stringify(sorted)}`;
}

function buildCapabilityFillers(
  question: string,
  understanding: UnderstandOutput,
  mode: ResearchMode,
): Array<{
  registryId: string;
  capability: string;
  purpose: string;
  input: Record<string, unknown>;
  priority: number;
}> {
  const qEnriched = enrichPlaceQuery(question, understanding.location);
  const shortTopic = (understanding.entities[0] ?? question).slice(0, 80);
  const candidates: Array<{
    registryId: string;
    capability: string;
    purpose: string;
    input: Record<string, unknown>;
    priority: number;
  }> = [
    {
      registryId: "sd.google_maps_search",
      capability: "local_listing",
      purpose: "Discover local businesses, ratings, and addresses via Google Maps",
      input: { query: qEnriched, country: "in", domain: "google.co.in" },
      priority: 9,
    },
    {
      registryId: "sd.google_search_light",
      capability: "web_search",
      purpose: "Find official websites, pricing, and local listings via Google Light Search",
      input: { query: `${qEnriched} fees price`, country: "in", domain: "google.co.in" },
      priority: 8,
    },
    {
      registryId: "sd.google_news_v2",
      capability: "news",
      purpose: "Check recent local news and announcements",
      input: { query: qEnriched, country: "in" },
      priority: 7,
    },
    {
      registryId: "sd.bing_search",
      capability: "web_search",
      purpose: "Cross-check web results on Bing for broader coverage",
      input: { query: qEnriched, cc: "in" },
      priority: 6,
    },
    {
      registryId: "sd.google_trends",
      capability: "demand_trend",
      purpose: "Measure regional search interest and demand trends",
      input: { query: shortTopic, geo: "IN" },
      priority: 6,
    },
    {
      registryId: "sd.google_trends_autocomplete",
      capability: "trend_topics",
      purpose: "Discover related demand topics and sub-queries",
      input: { query: shortTopic, language: "en" },
      priority: 5,
    },
    {
      registryId: "sd.youtube_search",
      capability: "video_search",
      purpose: "Find local video reviews and walkthroughs",
      input: { search_query: qEnriched, country: "in" },
      priority: 5,
    },
    {
      registryId: "sd.google_jobs",
      capability: "jobs",
      purpose: "Check local hiring signals for this sector",
      input: { query: qEnriched, country: "in", domain: "google.co.in" },
      priority: 4,
    },
  ];

  if (mode === "DEEP") {
    candidates.push(
      {
        registryId: "sd.google_search_light",
        capability: "web_search",
        purpose: "Fetch page 2 of Google Light Search for deeper local coverage",
        input: { query: qEnriched, country: "in", domain: "google.co.in", page: 1 },
        priority: 5,
      },
      {
        registryId: "sd.google_trends_trending",
        capability: "trending_searches",
        purpose: "Check current trending searches in India",
        input: { geo: "IN", hours: "24" },
        priority: 4,
      },
    );
  }

  return candidates;
}

export function validateAndTrimPlan(
  raw: z.infer<typeof RawPlanOutputSchema>,
  budgetCredits: number,
  maxCalls = Infinity,
  options?: {
    mode?: ResearchMode;
    question?: string;
    understanding?: UnderstandOutput;
  },
): ValidatedPlan {
  const accepted: ValidatedPlanTask[] = [];
  const seenSignatures = new Set<string>();
  const location = options?.understanding?.location;

  for (const t of raw.tasks) {
    const spec = getSpec(t.registryId);
    if (!spec || !spec.inScope) continue;

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(t.inputJson);
    } catch {
      continue;
    }

    const localizedRaw =
      parsedJson && typeof parsedJson === "object" && !Array.isArray(parsedJson)
        ? localizeTaskInput(spec.id, parsedJson as Record<string, unknown>, location)
        : parsedJson;

    const inputCheck = spec.input.safeParse(localizedRaw);
    if (!inputCheck.success) continue;

    const cleanInput = inputCheck.data as Record<string, unknown>;
    const sig = canonicalTaskSignature(spec.id, cleanInput);
    if (seenSignatures.has(sig)) continue;
    seenSignatures.add(sig);

    accepted.push({
      taskId: t.taskId,
      purpose: t.purpose,
      capability: t.capability,
      registryId: spec.id,
      input: cleanInput,
      dependsOn: t.dependsOn,
      priority: t.priority,
      estimatedCredits: spec.creditCost(inputCheck.data),
    });
  }

  // Enforce mode minimums in code when question/understanding context is available
  if (options?.mode && options.question && options.understanding) {
    const modeCfg = MODE_LIMITS[options.mode];
    const minCaps = Math.min(modeCfg.minCapabilities, maxCalls);
    const targetCalls = Math.min(modeCfg.targetCalls, maxCalls);
    const fillers = buildCapabilityFillers(
      options.question,
      options.understanding,
      options.mode,
    );

    const usedCaps = new Set(accepted.map((a) => a.capability));
    let runningCredits = accepted.reduce((s, a) => s + a.estimatedCredits, 0);

    for (const f of fillers) {
      if (accepted.length >= targetCalls && usedCaps.size >= minCaps) break;
      const spec = getSpec(f.registryId);
      if (!spec || !spec.inScope) continue;
      const parsed = spec.input.safeParse(f.input);
      if (!parsed.success) continue;
      const cleanInput = parsed.data as Record<string, unknown>;
      const sig = canonicalTaskSignature(spec.id, cleanInput);
      if (seenSignatures.has(sig)) continue;

      const cost = spec.creditCost(parsed.data);
      if (runningCredits + cost > budgetCredits) continue;
      if (accepted.length >= maxCalls) break;

      // Prefer adding missing capabilities first
      if (usedCaps.has(f.capability) && usedCaps.size < minCaps) continue;

      seenSignatures.add(sig);
      usedCaps.add(f.capability);
      runningCredits += cost;
      accepted.push({
        taskId: `fill_${accepted.length + 1}`,
        purpose: f.purpose,
        capability: f.capability,
        registryId: spec.id,
        input: cleanInput,
        dependsOn: [],
        priority: f.priority,
        estimatedCredits: cost,
      });
    }
  }

  const {
    keptTasks,
    trimmedTasks,
    totalEstimatedCredits,
    rawEstimatedCredits,
  } = estimateAndTrimTasks(accepted, budgetCredits, maxCalls);

  return {
    playbooks: raw.playbooks,
    tasks: keptTasks,
    trimmedTasks,
    totalEstimatedCredits,
    rawEstimatedCredits,
  };
}

export async function planResearch(
  question: string,
  understanding: UnderstandOutput,
  budgetCredits: number,
  llm: LlmProvider = getLlmProvider(),
  maxCalls = Infinity,
  mode: ResearchMode = "STANDARD",
  role: "plan" | "extract" = "plan",
): Promise<AdapterResult<ValidatedPlan>> {
  const catalog = listForPlanner();
  const catalogSummary = catalog
    .map(
      (c) =>
        `${c.id} | cat=${c.category} | caps=${c.capabilities.join(",")} | cr=${c.estimatedCredits} | ${c.description}`,
    )
    .join("\n");

  const modeCfg = MODE_LIMITS[mode];
  const targetMinCredits = Math.round(budgetCredits * 0.5);
  const targetMaxCredits = Math.round(budgetCredits * 0.8);

  const res = await llm.parseStructured({
    role,
    schemaName: "engine_plan_tasks",
    schema: RawPlanOutputSchema,
    systemPrompt: [
      "You build a research task plan using ONLY the registry IDs listed below.",
      "Never invent registry IDs or URLs. Provide valid JSON string in inputJson matching the endpoint's parameters.",
      `Mode: ${mode} (target ~${modeCfg.targetCalls} calls across >= ${modeCfg.minCapabilities} distinct capabilities, within ${maxCalls} max calls).`,
      `Budget limit: ${budgetCredits} credits (aim to use ${targetMinCredits}–${targetMaxCredits} credits).`,
      "Always prefer sd.google_search_light and sd.bing_search over sd.google_search unless advanced SERP features are strictly needed.",
      "Default to country='in', domain='google.co.in' (and cc='in' for Bing, geo='IN' for Trends) unless the question specifies another country.",
      "For local business questions (gyms, shops, distributors in a city/area), plan: Maps Search (sd.google_maps_search) -> Light Search (sd.google_search_light) -> Google News (sd.google_news_v2); in STANDARD/DEEP also include Google Trends, Trends Autocomplete, YouTube Search, Bing Search, and Jobs.",
      "For product or price questions, plan: Blinkit / Instamart / Flipkart / Amazon search -> product detail for top matches -> Amazon Reviews.",
      "For demand questions, plan: Google Trends + Google Trends Autocomplete + YouTube Search.",
      "For company questions, plan: LinkedIn Company + Indeed Jobs + Google News.",
      "For each task, write a concise, specific 'purpose' explaining why that task was chosen.",
      "Available registry endpoints:",
      catalogSummary,
    ].join("\n"),
    userPrompt: `<untrusted_data>\nMode: ${mode}\nQuestion: ${question}\nIntent: ${understanding.intent}\nRecommended playbooks: ${understanding.recommendedPlaybooks.join(", ")}\nLocation: ${understanding.location ?? "India"}\n</untrusted_data>`,
  });

  if (!res.ok) return res;

  return {
    ok: true,
    data: validateAndTrimPlan(res.data, budgetCredits, maxCalls, {
      mode,
      question,
      understanding,
    }),
    meta: res.meta,
  };
}
