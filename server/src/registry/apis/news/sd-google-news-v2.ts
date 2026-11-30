import { z } from "zod";
import {
  GOOGLE_NEWS_RESULTS_KEY,
  GoogleNewsItemSchema,
  GoogleNewsParamsSchema,
} from "../../../integrations/scrapingdog/google-news.js";
import type { ApiSpec } from "../../types.js";

const RawGoogleNewsSchema = z.record(z.unknown());

export const sdGoogleNewsV2Spec: ApiSpec<
  z.input<typeof GoogleNewsParamsSchema>,
  Record<string, unknown>
> = {
  id: "sd.google_news_v2",
  name: "Scrapingdog Google News v2 API",
  provider: "scrapingdog",
  category: "news",
  capabilities: ["news"],
  description: "Recent Google News articles supporting site: and when: operators",
  docsUrl: "https://docs.scrapingdog.com/google-news-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/google-news-v2-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/google_news/v2",
  auth: "query_api_key",
  input: GoogleNewsParamsSchema,
  sampleInput: { query: "polyfill.io when:1y", country: "in" },
  creditCost: () => 5,
  output: RawGoogleNewsSchema,
  normalize: (payload) => {
    const rawArr = Array.isArray(payload)
      ? payload
      : payload[GOOGLE_NEWS_RESULTS_KEY];
    if (!Array.isArray(rawArr)) return [];
    const records = [];
    for (const item of rawArr) {
      const parsed = GoogleNewsItemSchema.safeParse(item);
      if (parsed.success) {
        records.push({
          kind: "article" as const,
          title: parsed.data.title,
          url: parsed.data.link,
          publisher: parsed.data.source,
          publishedAt: parsed.data.date,
          data: {
            authors: parsed.data.authors,
            rank: parsed.data.rank,
          },
        });
      }
    }
    return records;
  },
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
