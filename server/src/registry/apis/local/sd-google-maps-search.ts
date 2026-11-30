import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  query: z.string().min(1),
  ll: z.string().optional(),
  domain: z.string().optional(),
  language: z.string().optional(),
  country: z.string().optional(),
  page: z.number().int().nonnegative().optional(),
  data: z.string().optional(),
  place_id: z.string().optional(),
});

const OutputSchema = z.object({
  search_results: z
    .array(
      z.object({
        title: z.string(),
        place_id: z.string().optional(),
        data_id: z.string().optional(),
        address: z.string().optional(),
        rating: z.number().optional(),
        reviews: z.number().optional(),
        type: z.string().optional(),
        phone: z.string().optional(),
        website: z.string().optional(),
      }),
    )
    .default([]),
});

export const sdGoogleMapsSearchSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.google_maps_search",
  name: "Scrapingdog Google Maps Search API",
  provider: "scrapingdog",
  category: "local",
  capabilities: ["local_listing"],
  description: "Search local businesses and places on Google Maps",
  docsUrl: "https://docs.scrapingdog.com/google-maps-search-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/google-maps-search-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/google_maps",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { query: "water distributors jaipur", country: "in", language: "en" },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) =>
    data.search_results.map((r) => ({
      kind: "listing",
      title: r.title,
      entityName: r.title,
      url: r.website,
      data: {
        placeId: r.place_id,
        dataId: r.data_id,
        address: r.address,
        rating: r.rating,
        reviews: r.reviews,
        type: r.type,
        phone: r.phone,
      },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
