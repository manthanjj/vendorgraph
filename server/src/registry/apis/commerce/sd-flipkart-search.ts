import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  url: z.string().url(),
  html: z.boolean().default(false),
});

const OutputSchema = z.record(z.unknown());

export const sdFlipkartSearchSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.flipkart_search",
  name: "Scrapingdog Flipkart Search API",
  provider: "scrapingdog",
  category: "commerce",
  capabilities: ["online_price", "marketplace_search"],
  description: "Fetch structured Flipkart search results from a Flipkart search URL",
  docsUrl: "https://docs.scrapingdog.com/flipkart-search-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/flipkart-search-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/flipkart/search",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: {
    url: "https://www.flipkart.com/search?q=tata+salt+1kg",
    html: false,
  },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) => [
    {
      kind: "price",
      data,
    },
  ],
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
