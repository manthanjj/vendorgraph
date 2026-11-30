import type { z } from "zod";
import {
  GoogleSearchParamsSchema,
  GoogleSearchResponseSchema,
} from "../../../integrations/scrapingdog/google-search.js";
import type { ApiSpec } from "../../types.js";

export const sdGoogleSearchSpec: ApiSpec<
  z.input<typeof GoogleSearchParamsSchema>,
  z.infer<typeof GoogleSearchResponseSchema>
> = {
  id: "sd.google_search",
  name: "Scrapingdog Google Search API",
  provider: "scrapingdog",
  category: "search",
  capabilities: ["web_search"],
  description: "Full Google SERP search results with organic links and snippets",
  docsUrl: "https://docs.scrapingdog.com/google-search-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/google-search-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/google",
  auth: "query_api_key",
  input: GoogleSearchParamsSchema,
  sampleInput: { query: "checkout.razorpay.com", country: "in", domain: "google.co.in" },
  creditCost: (input) => (input.mob_search ? 10 : 5),
  output: GoogleSearchResponseSchema,
  normalize: (data) =>
    data.organic_results.map((r) => ({
      kind: "listing",
      title: r.title,
      url: r.link,
      publisher: r.source,
      data: {
        snippet: r.snippet,
        displayedLink: r.displayed_link,
        rank: r.rank,
      },
    })),
  timeoutMs: 25_000,
  maxRetries: 1,
  fallbacks: ["sd.bing_search", "sd.google_search_light"],
  responseType: "json",
  inScope: true,
};
