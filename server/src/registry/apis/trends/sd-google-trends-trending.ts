import { z } from "zod";
import type { ApiSpec } from "../../types.js";

// UNVERIFIED: Credit cost not published in google-trends-trending-now-api docs
export const UNVERIFIED_TRENDS_TRENDING_CREDITS = 5;

const InputSchema = z.object({
  geo: z.string().min(2).max(4).default("IN"),
  hours: z.enum(["4", "24", "48", "168"]).optional(),
  language: z.string().min(2).max(10).optional(),
});

const TrendingSearchSchema = z.object({
  title: z.string(),
  start_timestamp: z.number().optional(),
  active: z.boolean().optional(),
  search_volume: z.number().optional(),
  increase_percentage: z.number().optional(),
  trend_breakdown: z.array(z.string()).optional(),
});

const OutputSchema = z.object({
  trending_searches: z.array(TrendingSearchSchema).default([]),
});

export const sdGoogleTrendsTrendingSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.google_trends_trending",
  name: "Scrapingdog Google Trends Trending Now API",
  provider: "scrapingdog",
  category: "trends",
  capabilities: ["demand_trend", "trending_searches"],
  description: "Fetch currently trending Google searches by country and time window",
  docsUrl: "https://www.scrapingdog.com/documentation/google-trends-trending-now-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/google_trends/trending_now",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { geo: "IN", hours: "24" },
  creditCost: () => UNVERIFIED_TRENDS_TRENDING_CREDITS,
  creditCostUnverified: true,
  output: OutputSchema,
  normalize: (data) =>
    data.trending_searches.map((t) => ({
      kind: "listing",
      title: t.title,
      data: {
        searchVolume: t.search_volume,
        increasePercentage: t.increase_percentage,
        active: t.active,
        trendBreakdown: t.trend_breakdown,
      },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
