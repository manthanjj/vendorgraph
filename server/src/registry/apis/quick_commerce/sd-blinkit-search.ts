import { z } from "zod";
import type { ApiSpec } from "../../types.js";

// Verified 2026-11-30 via live /account delta (5 credits base) + docs (pincode costs +1 lookup).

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
  creditCost: (input) => 5 + (input.pincode ? 1 : 0),
  output: OutputSchema,
  normalize: (data) => [
    {
      kind: "price",
      data,
    },
  ],
  timeoutMs: 12_000,
  maxRetries: 1,
  fallbacks: ["sd.swiggy_instamart_search"],
  responseType: "json",
  inScope: true,
};
