import { z } from "zod";
import type { Adapter, AdapterContext, AdapterResult } from "../adapter.js";
import {
  getScrapingdogClient,
  PLAIN_TIMEOUT_MS,
  type ScrapingdogClient,
} from "./client.js";

export const GoogleSearchParamsSchema = z.object({
  query: z.string().min(1),
  page: z.number().int().nonnegative().optional(),
  country: z.string().min(2).max(4).optional(),
  language: z.string().min(2).max(10).optional(),
  domain: z.string().optional(),
  mob_search: z.boolean().optional(),
});

export type GoogleSearchParams = z.input<typeof GoogleSearchParamsSchema>;

export const GoogleSearchOrganicResultSchema = z.object({
  title: z.string(),
  link: z.string(),
  displayed_link: z.string().optional(),
  source: z.string().optional(),
  snippet: z.string().optional(),
  rank: z.number().int().optional(),
});

export const GoogleSearchResponseSchema = z.object({
  organic_results: z.array(GoogleSearchOrganicResultSchema).default([]),
});

export type GoogleSearchData = z.infer<typeof GoogleSearchResponseSchema>;

export class GoogleSearchAdapter
  implements Adapter<GoogleSearchParams, GoogleSearchData>
{
  readonly name = "googleSearch";

  constructor(private readonly client: ScrapingdogClient = getScrapingdogClient()) {}

  isEnabled(): boolean {
    return true;
  }

  isConfigured(): boolean {
    return this.client.isConfigured();
  }

  creditsFor(params: GoogleSearchParams): number {
    return params.mob_search ? 10 : 5;
  }

  async execute(
    rawParams: GoogleSearchParams,
    ctx?: AdapterContext,
  ): Promise<AdapterResult<GoogleSearchData>> {
    const parsed = GoogleSearchParamsSchema.parse(rawParams);
    const res = await this.client.request<unknown>({
      api: this.name,
      endpoint: "/google",
      params: {
        query: parsed.query,
        page: parsed.page,
        country: parsed.country,
        language: parsed.language,
        domain: parsed.domain,
        mob_search: parsed.mob_search,
      },
      credits: this.creditsFor(parsed),
      timeoutMs: PLAIN_TIMEOUT_MS,
      responseType: "json",
      ctx,
    });

    if (!res.ok) return res;

    const validated = GoogleSearchResponseSchema.safeParse(res.data.payload);
    if (!validated.success) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESPONSE",
          message: "Google Search response failed schema validation",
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
