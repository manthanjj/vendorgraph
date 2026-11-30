import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  search_query: z.string().min(1),
  country: z.string().min(2).max(4).optional(),
  language: z.string().min(2).max(10).optional(),
  sp: z.string().optional(),
});

const VideoResultSchema = z.object({
  title: z.string(),
  link: z.string(),
  channel: z
    .object({
      name: z.string().optional(),
      link: z.string().optional(),
      verified: z.boolean().optional(),
    })
    .optional(),
  published_date: z.string().optional(),
  views: z.string().optional(),
  length: z.string().optional(),
  description: z.string().optional(),
});

const OutputSchema = z.object({
  channel_results: z.array(z.record(z.unknown())).default([]),
  video_results: z.array(VideoResultSchema).default([]),
});

export const sdYoutubeSearchSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.youtube_search",
  name: "Scrapingdog YouTube Search API",
  provider: "scrapingdog",
  category: "video",
  capabilities: ["video_search", "reviews", "demand_trend"],
  description: "Search YouTube videos and channels for reviews, demand, and commentary",
  docsUrl: "https://www.scrapingdog.com/documentation/youtube-search-api/",
  statusUrl: "https://www.scrapingdog.com/status/apis/youtube-search-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/youtube/search",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { search_query: "bisleri distributorship review", country: "in" },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) =>
    data.video_results.map((v) => ({
      kind: "post",
      title: v.title,
      url: v.link,
      publisher: v.channel?.name,
      data: {
        views: v.views,
        length: v.length,
        publishedDate: v.published_date,
        description: v.description,
      },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
