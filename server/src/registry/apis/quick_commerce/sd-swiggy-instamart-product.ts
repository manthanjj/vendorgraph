import { z } from "zod";
import type { ApiSpec } from "../../types.js";

// UNVERIFIED: Credit cost not published in swiggy-instamart-product-api docs
export const UNVERIFIED_INSTAMART_PRODUCT_CREDITS = 5;

const InputSchema = z.object({
  product_id: z.string().min(1),
  pincode: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

const OutputSchema = z.object({
  product: z
    .object({
      spin_id: z.string().optional(),
      name: z.string().optional(),
      brand: z.string().optional(),
      quantity: z.string().optional(),
      mrp: z.number().optional(),
      offer_price: z.number().optional(),
      in_stock: z.boolean().optional(),
      product_url: z.string().optional(),
    })
    .optional(),
});

export const sdSwiggyInstamartProductSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.swiggy_instamart_product",
  name: "Scrapingdog Swiggy Instamart Product API",
  provider: "scrapingdog",
  category: "quick_commerce",
  capabilities: ["product_detail", "shelf_price"],
  description: "Fetch Swiggy Instamart product detail, offer price, and stock by spin_id",
  docsUrl: "https://www.scrapingdog.com/documentation/swiggy-instamart-product-api/",
  statusUrl: "https://www.scrapingdog.com/status/apis/swiggy-instamart-product-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/swiggy/instamart/product",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { product_id: "9XJCBD88DO", pincode: "302018" },
  creditCost: () => UNVERIFIED_INSTAMART_PRODUCT_CREDITS,
  creditCostUnverified: true,
  output: OutputSchema,
  normalize: (data) =>
    data.product
      ? [
          {
            kind: "price",
            title: data.product.name,
            entityName: data.product.name,
            url: data.product.product_url,
            data: {
              platform: "Swiggy Instamart",
              productId: data.product.spin_id,
              brand: data.product.brand,
              price: data.product.offer_price,
              mrp: data.product.mrp,
              quantity: data.product.quantity,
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
