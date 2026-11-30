import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  query: z.string().min(1).max(100),
  data_type: z.enum(["TIMESERIES", "GEO_MAP", "GEO_MAP_0"]).default("TIMESERIES"),
  geo: z.string().optional(),
  region: z.enum(["COUNTRY", "REGION", "DMA", "CITY"]).optional(),
});

const OutputSchema = z.record(z.unknown());

export const sdGoogleTrendsSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.google_trends",
  name: "Scrapingdog Google Trends API",
  provider: "scrapingdog",
  category: "trends",
  capabilities: ["demand_trend", "interest_trend"],
  description: "Google Trends interest over time and regional breakdown",
  docsUrl: "https://docs.scrapingdog.com/google-trends-api",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/google_trends",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { query: "millet snacks", data_type: "TIMESERIES", geo: "IN" },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) => [
    {
      kind: "quote",
      data,
    },
  ],
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
