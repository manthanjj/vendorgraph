import { z } from "zod";
import type { ApiSpec } from "../../types.js";

// UNVERIFIED: Credit cost not published in blinkit-product-api docs
export const UNVERIFIED_BLINKIT_PRODUCT_CREDITS = 5;

const InputSchema = z.object({
  product_id: z.string().min(1),
  pincode: z.string().optional(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  html: z.boolean().default(false),
});

const OutputSchema = z.object({
  product: z
    .object({
      product_id: z.union([z.string(), z.number()]).optional(),
      name: z.string().optional(),
      brand: z.string().optional(),
      price: z.number().optional(),
      mrp: z.number().optional(),
      discount: z.string().optional(),
      unit: z.string().optional(),
      in_stock: z.boolean().optional(),
      inventory: z.number().optional(),
    })
    .optional(),
});

export const sdBlinkitProductSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.blinkit_product",
  name: "Scrapingdog Blinkit Product API",
  provider: "scrapingdog",
  category: "quick_commerce",
  capabilities: ["product_detail", "shelf_price"],
  description: "Fetch Blinkit product detail, price, MRP, and stock by product_id",
  docsUrl: "https://www.scrapingdog.com/documentation/blinkit-product-api/",
  statusUrl: "https://www.scrapingdog.com/status/apis/blinkit-product-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/blinkit/product",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { product_id: "1383282", pincode: "302018" },
  creditCost: (input) =>
    UNVERIFIED_BLINKIT_PRODUCT_CREDITS + (input.pincode ? 1 : 0),
  creditCostUnverified: true,
  output: OutputSchema,
  normalize: (data) =>
    data.product
      ? [
          {
            kind: "price",
            title: data.product.name,
            entityName: data.product.name,
            data: {
              platform: "Blinkit",
              productId: data.product.product_id,
              brand: data.product.brand,
              price: data.product.price,
              mrp: data.product.mrp,
              unit: data.product.unit,
              inStock: data.product.in_stock,
            },
          },
        ]
      : [],
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
