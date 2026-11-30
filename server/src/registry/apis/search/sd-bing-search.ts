import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  query: z.string().min(1),
  cc: z.string().min(2).max(4).optional(),
  mkt: z.string().optional(),
  lat: z.string().optional(),
  lon: z.string().optional(),
  first: z.number().int().positive().optional(),
  count: z.number().int().min(1).max(50).optional(),
  safeSearch: z.enum(["Off", "Moderate", "Strict"]).optional(),
  filters: z.string().optional(),
});

const BingResultItemSchema = z.object({
  title: z.string(),
  link: z.string(),
  displayed_link: z.string().optional(),
  snippet: z.string().optional(),
  rank: z.number().int().optional(),
  images: z.array(z.unknown()).optional(),
});

const OutputSchema = z.object({
  bing_data: z.array(BingResultItemSchema).default([]),
});

export const sdBingSearchSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.bing_search",
  name: "Scrapingdog Bing Search API",
  provider: "scrapingdog",
  category: "search",
  capabilities: ["web_search"],
  description: "Bing SERP search results (fallback for Google Search)",
  docsUrl: "https://www.scrapingdog.com/documentation/bing-search-api/",
  statusUrl: "https://www.scrapingdog.com/status/apis/bing-search-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/bing/search",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { query: "bisleri distributors jaipur", cc: "in" },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) =>
    data.bing_data.map((r) => ({
      kind: "listing",
      title: r.title,
      url: r.link,
      data: {
        snippet: r.snippet,
        displayedLink: r.displayed_link,
        rank: r.rank,
      },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  fallbacks: ["sd.google_search_light"],
  responseType: "json",
  inScope: true,
};
