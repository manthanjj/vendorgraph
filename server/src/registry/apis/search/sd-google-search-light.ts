import { z } from "zod";
import type { ApiSpec } from "../../types.js";

// UNVERIFIED: Confirm whether Light Search uses /google_light or /google with advance_search=false
export const GOOGLE_LIGHT_ENDPOINT_UNVERIFIED = "/google";

const InputSchema = z.object({
  query: z.string().min(1),
  country: z.string().min(2).max(4).optional(),
  language: z.string().min(2).max(10).optional(),
  domain: z.string().optional(),
  page: z.number().int().nonnegative().optional(),
  advance_search: z.literal(false).default(false),
});

const OutputSchema = z.object({
  organic_results: z
    .array(
      z.object({
        title: z.string(),
        link: z.string(),
        displayed_link: z.string().optional(),
        snippet: z.string().optional(),
        rank: z.number().int().optional(),
      }),
    )
    .default([]),
});

export const sdGoogleSearchLightSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.google_search_light",
  name: "Scrapingdog Google Light Search API",
  provider: "scrapingdog",
  category: "search",
  capabilities: ["web_search"],
  description: "Fast lightweight Google SERP organic results (default search)",
  docsUrl: "https://docs.scrapingdog.com/google-light-search-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/google-search-light-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: GOOGLE_LIGHT_ENDPOINT_UNVERIFIED,
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { query: "bisleri distributors jaipur", country: "in", domain: "google.co.in" },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) =>
    data.organic_results.map((r) => ({
      kind: "listing",
      title: r.title,
      url: r.link,
      data: {
        snippet: r.snippet,
        displayedLink: r.displayed_link,
        rank: r.rank,
      },
    })),
  timeoutMs: 30_000,
  maxRetries: 3,
  fallbacks: ["sd.google_search"],
  responseType: "json",
  inScope: true,
};
