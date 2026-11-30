import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  data_id: z.string().min(1),
  language: z.string().optional(),
  sort_by: z
    .enum(["qualityScore", "newestFirst", "ratingHigh", "ratingLow"])
    .optional(),
  topic_id: z.string().optional(),
  results: z.number().int().min(1).max(20).optional(),
  next_page_token: z.string().optional(),
});

const OutputSchema = z.object({
  reviews_results: z
    .array(
      z.object({
        rating: z.number().optional(),
        snippet: z.string().optional(),
        date: z.string().optional(),
        user: z.object({ name: z.string().optional() }).optional(),
      }),
    )
    .default([]),
});

export const sdGoogleMapsReviewsSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.google_maps_reviews",
  name: "Scrapingdog Google Maps Reviews API",
  provider: "scrapingdog",
  category: "local",
  capabilities: ["reviews"],
  description: "Fetch customer reviews for a Google Maps listing by data_id",
  docsUrl: "https://docs.scrapingdog.com/google-maps-reviews-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/google-maps-reviews-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/google_maps/reviews",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { data_id: "0x89c259a9b3117469:0xd134e199a405a163", results: 5 },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) =>
    data.reviews_results.map((r) => ({
      kind: "review",
      publishedAt: r.date,
      data: {
        rating: r.rating,
        snippet: r.snippet,
        author: r.user?.name,
      },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
