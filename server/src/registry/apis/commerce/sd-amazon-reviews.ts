import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  asin: z.string().min(1),
  domain: z.string().min(2).default("in"),
  page: z.number().int().positive().default(1),
  sort_by: z.enum(["helpful", "recent"]).optional(),
  filter_by_star: z
    .enum([
      "all_stars",
      "five_star",
      "four_star",
      "three_star",
      "two_star",
      "one_star",
      "positive",
      "critical",
    ])
    .optional(),
  reviewer_type: z.enum(["all_reviews", "avp_only_reviews"]).optional(),
});

const ReviewItemSchema = z.object({
  user: z.string().optional(),
  title: z.string().optional(),
  date: z.string().optional(),
  rating: z.union([z.number(), z.string()]).optional(),
  review: z.string().optional(),
});

const OutputSchema = z.object({
  reviews: z.number().optional(),
  rating: z.number().optional(),
  actual_reviews: z.number().optional(),
  customer_reviews: z.array(ReviewItemSchema).default([]),
});

export const sdAmazonReviewsSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.amazon_reviews",
  name: "Scrapingdog Amazon Reviews API",
  provider: "scrapingdog",
  category: "commerce",
  capabilities: ["product_reviews", "reviews"],
  description: "Fetch customer reviews and ratings for an Amazon ASIN",
  docsUrl: "https://www.scrapingdog.com/documentation/amazon-reviews-api/",
  statusUrl: "https://www.scrapingdog.com/status/apis/amazon-reviews-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/amazon/reviews",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { asin: "B07H8X5N5L", domain: "in", page: 1 },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) =>
    data.customer_reviews.map((r) => ({
      kind: "review",
      title: r.title,
      data: {
        user: r.user,
        rating: r.rating,
        date: r.date,
        review: r.review,
        overallRating: data.rating,
      },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
