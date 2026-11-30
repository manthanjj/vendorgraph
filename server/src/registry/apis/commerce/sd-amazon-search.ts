import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  query: z.string().min(1),
  domain: z.string().default("in"),
  page: z.number().int().positive().default(1),
  postal_code: z.string().optional(),
  s: z.string().optional(),
});

const OutputSchema = z.object({
  results: z
    .array(
      z.object({
        title: z.string().optional(),
        asin: z.string().optional(),
        url: z.string().optional(),
        price_string: z.string().optional(),
        price: z.number().optional(),
        stars: z.number().optional(),
        total_reviews: z.number().optional(),
      }),
    )
    .default([]),
});

export const sdAmazonSearchSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.amazon_search",
  name: "Scrapingdog Amazon Search API",
  provider: "scrapingdog",
  category: "commerce",
  capabilities: ["online_price", "marketplace_search"],
  description: "Search Amazon product listings, prices, and ratings",
  docsUrl: "https://docs.scrapingdog.com/amazon-search-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/amazon-search-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/amazon/search",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { query: "tata salt 1kg", domain: "in", page: 1 },
  creditCost: () => 1,
  output: OutputSchema,
  normalize: (data) =>
    data.results.map((r) => ({
      kind: "price",
      title: r.title,
      url: r.url,
      data: {
        asin: r.asin,
        price: r.price,
        priceString: r.price_string,
        stars: r.stars,
        totalReviews: r.total_reviews,
      },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
