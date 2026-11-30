import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  search: z.string().min(1),
  "per-page": z.number().int().min(1).max(25).default(5),
});

const OutputSchema = z.object({
  results: z
    .array(
      z.object({
        id: z.string(),
        title: z.string().nullable().optional(),
        publication_year: z.number().int().nullable().optional(),
        cited_by_count: z.number().int().optional(),
        doi: z.string().nullable().optional(),
      }),
    )
    .default([]),
});

export const openalexWorksSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "openalex.works",
  name: "OpenAlex Works Search",
  provider: "openalex",
  category: "academic",
  capabilities: ["scholarly_search", "citations"],
  description: "Search academic works and citation counts via OpenAlex (free key)",
  docsUrl: "https://docs.openalex.org/api-entities/works",
  checkedAt: "2026-11-30",
  method: "GET",
  baseUrl: "https://api.openalex.org",
  endpoint: "/works",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { search: "solar panel recycling", "per-page": 5 },
  creditCost: () => 0,
  output: OutputSchema,
  normalize: (data) =>
    data.results.map((w) => ({
      kind: "paper",
      title: w.title ?? undefined,
      url: w.doi ?? w.id,
      publishedAt: w.publication_year ? String(w.publication_year) : undefined,
      data: {
        id: w.id,
        citedByCount: w.cited_by_count,
        doi: w.doi,
      },
    })),
  timeoutMs: 20_000,
  maxRetries: 2,
  fallbacks: ["semantic_scholar.papers"],
  responseType: "json",
  inScope: true,
};
