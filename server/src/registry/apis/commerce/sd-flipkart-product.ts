import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  url: z.string().url(),
  html: z.boolean().default(false),
});

const OutputSchema = z.object({
  product_results: z
    .object({
      title: z.string().optional(),
      brand: z.string().optional(),
      description: z.string().optional(),
      price: z.union([z.number(), z.string()]).optional(),
      previous_price: z.union([z.number(), z.string()]).optional(),
      discount: z.string().optional(),
      delivery_date: z.string().optional(),
      seller: z
        .object({
          name: z.string().optional(),
          rating: z.union([z.number(), z.string()]).optional(),
        })
        .optional(),
    })
    .optional(),
});

export const sdFlipkartProductSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.flipkart_product",
  name: "Scrapingdog Flipkart Product API",
  provider: "scrapingdog",
  category: "commerce",
  capabilities: ["product_detail", "online_price"],
  description: "Fetch Flipkart product pricing, seller, and specs by product URL",
  docsUrl: "https://www.scrapingdog.com/documentation/flipkart-product-api/",
  statusUrl: "https://www.scrapingdog.com/status/apis/flipkart-product-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/flipkart/product",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: {
    url: "https://www.flipkart.com/tata-salt-iodized/p/itm1234567890",
  },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) =>
    data.product_results
      ? [
          {
            kind: "price",
            title: data.product_results.title,
            entityName: data.product_results.title,
            data: {
              platform: "Flipkart",
              brand: data.product_results.brand,
              price: data.product_results.price,
              previousPrice: data.product_results.previous_price,
              discount: data.product_results.discount,
              seller: data.product_results.seller,
            },
          },
        ]
      : [],
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
