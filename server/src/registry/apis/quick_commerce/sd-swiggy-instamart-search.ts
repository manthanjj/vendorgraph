import { z } from "zod";
import type { ApiSpec } from "../../types.js";

// UNVERIFIED: Confirm exact Swiggy Instamart search credit cost from live account delta
export const UNVERIFIED_INSTAMART_CREDITS = 5;

const InputSchema = z.object({
  query: z.string().min(1),
  pincode: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  html: z.boolean().default(false),
});

const OutputSchema = z.record(z.unknown());

export const sdSwiggyInstamartSearchSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.swiggy_instamart_search",
  name: "Scrapingdog Swiggy Instamart Search API",
  provider: "scrapingdog",
  category: "quick_commerce",
  capabilities: ["shelf_price", "marketplace_search"],
  description: "Search Swiggy Instamart products and prices by pincode or lat/lng",
  docsUrl: "https://docs.scrapingdog.com/swiggy-instamart-search-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/swiggy-instamart-search-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/swiggy_instamart/search",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { query: "tata salt 1kg", pincode: "302001" },
  creditCost: () => UNVERIFIED_INSTAMART_CREDITS,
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
  responseType: "json",
  inScope: true,
};
