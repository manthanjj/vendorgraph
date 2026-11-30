import { z } from "zod";
import type { ApiSpec } from "../../types.js";

// UNVERIFIED: Confirm exact Blinkit search credit cost from live account delta
export const UNVERIFIED_BLINKIT_CREDITS = 5;

const InputSchema = z.object({
  query: z.string().min(1),
  page: z.number().int().positive().default(1),
  pincode: z.string().optional(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  html: z.boolean().default(false),
});

const OutputSchema = z.record(z.unknown());

export const sdBlinkitSearchSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.blinkit_search",
  name: "Scrapingdog Blinkit Search API",
  provider: "scrapingdog",
  category: "quick_commerce",
  capabilities: ["shelf_price", "marketplace_search"],
  description: "Search Blinkit quick-commerce products and prices by pincode/coords",
  docsUrl: "https://docs.scrapingdog.com/blinkit-search-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/blinkit-search-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/blinkit/search",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { query: "tata salt 1kg", pincode: "302001", page: 1 },
  creditCost: (input) =>
    UNVERIFIED_BLINKIT_CREDITS + (input.pincode ? 1 : 0),
  creditCostUnverified: true,
  output: OutputSchema,
  normalize: (data) => [
    {
      kind: "price",
      data,
    },
  ],
  timeoutMs: 30_000,
  maxRetries: 3,
  fallbacks: ["sd.swiggy_instamart_search"],
  responseType: "json",
  inScope: true,
};
