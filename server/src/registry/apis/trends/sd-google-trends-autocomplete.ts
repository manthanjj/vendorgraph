import { z } from "zod";
import type { ApiSpec } from "../../types.js";

// UNVERIFIED: Credit cost not published in google-trends-autocomplete-api docs
export const UNVERIFIED_TRENDS_AUTOCOMPLETE_CREDITS = 5;

const InputSchema = z.object({
  query: z.string().min(1),
  language: z.string().min(2).max(10).default("en"),
});

const SuggestionSchema = z.object({
  mid: z.string().optional(),
  title: z.string(),
  type: z.string().optional(),
  link: z.string().optional(),
});

const OutputSchema = z.object({
  suggestions: z.array(SuggestionSchema).default([]),
});

export const sdGoogleTrendsAutocompleteSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.google_trends_autocomplete",
  name: "Scrapingdog Google Trends Autocomplete API",
  provider: "scrapingdog",
  category: "trends",
  capabilities: ["demand_trend", "trend_topics"],
  description: "Fetch Google Trends topic suggestions and mid codes for a query",
  docsUrl: "https://www.scrapingdog.com/documentation/google-trends-autocomplete-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/google_trends/autocomplete",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { query: "millet snacks", language: "en" },
  creditCost: () => UNVERIFIED_TRENDS_AUTOCOMPLETE_CREDITS,
  creditCostUnverified: true,
  output: OutputSchema,
  normalize: (data) =>
    data.suggestions.map((s) => ({
      kind: "listing",
      title: s.title,
      url: s.link,
      data: { mid: s.mid, type: s.type },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
