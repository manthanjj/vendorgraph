import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  v: z.string().min(1),
  country: z.string().min(2).max(4).optional(),
  language: z.string().min(2).max(10).optional(),
  next_page_token: z.string().optional(),
});

const CommentSchema = z.object({
  comment_id: z.string().optional(),
  link: z.string().optional(),
  published_date: z.string().optional(),
  text: z.string().optional(),
  channel: z
    .object({
      handle: z.string().optional(),
      link: z.string().optional(),
    })
    .optional(),
});

const OutputSchema = z.object({
  total_comments: z.number().optional(),
  comments: z.array(CommentSchema).default([]),
});

export const sdYoutubeCommentsSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.youtube_comments",
  name: "Scrapingdog YouTube Comments API",
  provider: "scrapingdog",
  category: "video",
  capabilities: ["reviews", "video_comments"],
  description: "Fetch YouTube video comments by video ID (?v=...)",
  docsUrl: "https://www.scrapingdog.com/documentation/youtube-comment-api/",
  statusUrl: "https://www.scrapingdog.com/status/apis/youtube-comments-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/youtube/comments",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { v: "GOxYIfnvB-w", country: "in" },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) =>
    data.comments.map((c) => ({
      kind: "review",
      url: c.link,
      publisher: c.channel?.handle,
      data: {
        commentId: c.comment_id,
        publishedDate: c.published_date,
        text: c.text,
      },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
