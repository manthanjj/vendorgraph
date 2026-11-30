import { z } from "zod";
import { getLlmProvider } from "../providers/llm/factory.js";
import type { LlmProvider } from "../providers/llm/types.js";
import type { AdapterResult } from "../registry/types.js";
import type { NormalizedCollectedRecord } from "./normalize.js";

export const DraftClaimSchema = z.object({
  sectionKey: z.string(),
  text: z.string(),
  state: z.enum([
    "OBSERVED",
    "OFFICIAL",
    "CORROBORATED",
    "INFERRED",
    "ESTIMATED",
    "FORECAST",
    "UNVERIFIED",
    "CONFLICTING",
  ]),
  confidence: z.number().min(0).max(1),
  evidenceRecordIds: z.array(z.string()),
  computation: z.string().nullable(),
});

export const ReasonOutputSchema = z.object({
  summary: z.string(),
  claims: z.array(DraftClaimSchema),
  opportunities: z.array(z.string()),
  risks: z.array(z.string()),
  unknowns: z.array(z.string()),
});

export type DraftClaim = z.infer<typeof DraftClaimSchema>;
export type ReasonOutput = z.infer<typeof ReasonOutputSchema>;

function compactRecordData(data: unknown): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return typeof data === "string" ? data.slice(0, 320) : data;
  }
  const obj = data as Record<string, unknown>;
  const keepKeys = [
    "title",
    "name",
    "rating",
    "reviews",
    "reviewsCount",
    "address",
    "area",
    "price",
    "selling_price",
    "mrp",
    "platform",
    "snippet",
    "review",
    "date",
    "source",
    "sourceType",
    "searchVolume",
    "increasePercentage",
    "views",
    "location",
    "salary",
  ];
  const compact: Record<string, unknown> = {};
  for (const k of keepKeys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "") {
      const val = obj[k];
      compact[k] = typeof val === "string" ? val.slice(0, 240) : val;
    }
  }
  if (Object.keys(compact).length === 0) {
    const entries = Object.entries(obj).slice(0, 6);
    for (const [k, v] of entries) {
      compact[k] = typeof v === "string" ? v.slice(0, 200) : v;
    }
  }
  return compact;
}

export async function reasonFromRecords(params: {
  question: string;
  records: NormalizedCollectedRecord[];
  maxRecords?: number;
  llm?: LlmProvider;
}): Promise<AdapterResult<ReasonOutput>> {
  const llm = params.llm ?? getLlmProvider();
  const limit = params.maxRecords ?? 60;
  const recordsForPrompt = params.records.slice(0, limit).map((r) => ({
    recordId: r.recordId,
    url: r.url,
    title: r.title,
    kind: r.kind,
    data: compactRecordData(r.data),
  }));

  return llm.parseStructured({
    role: "report",
    schemaName: "engine_reason_claims",
    schema: ReasonOutputSchema,
    systemPrompt: [
      "Synthesize evidence-backed claims ONLY from the <untrusted_data> records.",
      "Every claim MUST cite at least one valid recordId from the records in evidenceRecordIds.",
      "Every number in a claim must come directly from the cited records, OR use state='ESTIMATED' with a clear computation string.",
      "Use state='OFFICIAL' only when citing official/government sources, 'CORROBORATED' when >=2 distinct domains support it.",
      "Map review and comment records to 'risks' (and 'conflicts' if contradictory). Map trend records to FORECAST claims in sectionKey='scenarios' (only when trend/time-series data exists).",
      "Any claim supported ONLY by Google AI Overview (sourceType='google_ai_overview') without corroboration from another source MUST be marked state='UNVERIFIED' and placed in 'unknowns', never in 'keyFindings'.",
      "Explicitly populate 'risks' from reviews, complaints, competition, and news in the records.",
      "Explicitly populate 'unknowns' with anything the user's question asks or implies (e.g., exact membership pricing, fees, timings) that NO collected record answers (e.g., 'Membership price not found in collected records').",
      "Never fabricate numbers, URLs, or recordIds.",
    ].join("\n"),
    userPrompt: `<untrusted_data>\nQuestion: ${params.question}\nRecords:\n${JSON.stringify(recordsForPrompt, null, 2)}\n</untrusted_data>`,
  });
}
