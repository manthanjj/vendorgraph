import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  url: z.string().url().optional(),
  collection_uuid: z.string().optional(),
  collection_group_id: z.string().optional(),
  pincode: z.string().optional(),
  lat: z.number().optional(),
  lon: z.number().optional(),
});

const OutputSchema = z.object({
  total_results: z.number().optional(),
  products: z.array(z.record(z.unknown())).default([]),
});

export const sdBlinkitListingSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.blinkit_listing",
  name: "Scrapingdog Blinkit Category Listing API",
  provider: "scrapingdog",
  category: "quick_commerce",
  capabilities: ["marketplace_search", "shelf_price"],
  description: "Fetch Blinkit category/collection product listings and prices",
  docsUrl: "https://www.scrapingdog.com/documentation/blinkit-listing-api/",
  statusUrl: "https://www.scrapingdog.com/status/apis/blinkit-listing-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/blinkit/listing",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: {
    collection_uuid: "OTg3NjU0MzIxMjM0NTMzNTU=",
    collection_group_id: "11596",
    pincode: "302018",
  },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) =>
    data.products.map((p) => ({
      kind: "price",
      title: typeof p.name === "string" ? p.name : undefined,
      data: { platform: "Blinkit", ...p },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
