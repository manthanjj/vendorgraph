import { z } from "zod";
import type { Adapter, AdapterContext, AdapterResult } from "../adapter.js";
import {
  getScrapingdogClient,
  PLAIN_TIMEOUT_MS,
  type ScrapingdogClient,
} from "./client.js";

// Verified 2026-11-30 from https://www.scrapingdog.com/documentation/google-news-api/: top-level key is news_results.
export const GOOGLE_NEWS_RESULTS_KEY = "news_results";

export const GoogleNewsParamsSchema = z.object({
  query: z.string().min(1),
  country: z.string().min(2).max(4).optional(),
  language: z.string().min(2).max(10).optional(),
});

export type GoogleNewsParams = z.input<typeof GoogleNewsParamsSchema>;

export const GoogleNewsItemSchema = z.object({
  title: z.string(),
  link: z.string(),
  source: z.string().optional(),
  authors: z.array(z.string()).optional(),
  date: z.string().optional(),
  rank: z.number().int().optional(),
});

export const GoogleNewsResponseSchema = z.object({
  results: z.array(GoogleNewsItemSchema),
});

export type GoogleNewsData = z.infer<typeof GoogleNewsResponseSchema>;

export class GoogleNewsAdapter
  implements Adapter<GoogleNewsParams, GoogleNewsData>
{
  readonly name = "googleNews";

  constructor(private readonly client: ScrapingdogClient = getScrapingdogClient()) {}

  isEnabled(): boolean {
    return true;
  }

  isConfigured(): boolean {
    return this.client.isConfigured();
  }

  creditsFor(): number {
    return 5;
  }

  async execute(
    rawParams: GoogleNewsParams,
    ctx?: AdapterContext,
  ): Promise<AdapterResult<GoogleNewsData>> {
    const parsed = GoogleNewsParamsSchema.parse(rawParams);
    const res = await this.client.request<Record<string, unknown>>({
      api: this.name,
      endpoint: "/google_news/v2",
      params: {
        query: parsed.query,
        country: parsed.country,
        language: parsed.language,
      },
      credits: this.creditsFor(),
      timeoutMs: PLAIN_TIMEOUT_MS,
      responseType: "json",
      ctx,
    });

    if (!res.ok) return res;

    const payload = res.data.payload;
    const rawArray = Array.isArray(payload)
      ? payload
      : payload && typeof payload === "object"
        ? payload[GOOGLE_NEWS_RESULTS_KEY]
        : undefined;

    const validated = GoogleNewsResponseSchema.safeParse({
      results: Array.isArray(rawArray) ? rawArray : [],
    });

    if (!validated.success) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESPONSE",
          message: "Google News response failed schema validation",
          retryable: false,
          httpStatus: res.data.httpStatus,
        },
        meta: res.meta,
      };
    }

    return {
      ok: true,
      data: validated.data,
      meta: res.meta,
    };
  }
}
