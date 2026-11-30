import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().min(1).max(20).default(5),
  fields: z
    .string()
    .default("title,year,citationCount,url,authors"),
});

const OutputSchema = z.object({
  data: z
    .array(
      z.object({
        paperId: z.string(),
        title: z.string(),
        year: z.number().int().nullable().optional(),
        citationCount: z.number().int().optional(),
        url: z.string().optional(),
      }),
    )
    .default([]),
});

export const semanticScholarPapersSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "semantic_scholar.papers",
  name: "Semantic Scholar Paper Search",
  provider: "semantic_scholar",
  category: "academic",
  capabilities: ["scholarly_search", "citations"],
  description:
    "Search academic papers via Semantic Scholar (1 req/s limit, attribution required)",
  docsUrl: "https://api.semanticscholar.org/api-docs/graph#tag/Paper-Data/operation/get_graph_paper_relevance_search",
  checkedAt: "2026-11-30",
  method: "GET",
  baseUrl: "https://api.semanticscholar.org",
  endpoint: "/graph/v1/paper/search",
  auth: "header",
  input: InputSchema,
  sampleInput: { query: "solar panel recycling", limit: 5 },
  creditCost: () => 0,
  output: OutputSchema,
  normalize: (res) =>
    res.data.map((p) => ({
      kind: "paper",
      title: p.title,
      url: p.url,
      publisher: "Semantic Scholar",
      publishedAt: p.year ? String(p.year) : undefined,
      data: {
        paperId: p.paperId,
        citationCount: p.citationCount,
        attribution: "Data provided by Semantic Scholar",
      },
    })),
  timeoutMs: 20_000,
  maxRetries: 2,
  responseType: "json",
  inScope: true,
};
