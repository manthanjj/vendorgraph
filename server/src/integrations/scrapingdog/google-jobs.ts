import { z } from "zod";
import { loadEnv } from "../../config/env.js";
import type { Adapter, AdapterContext, AdapterResult } from "../adapter.js";
import {
  getScrapingdogClient,
  PLAIN_TIMEOUT_MS,
  type ScrapingdogClient,
} from "./client.js";

// Verified 2026-11-30 from https://www.scrapingdog.com/documentation/google-jobs-api/: top-level key is jobs_results.
export const GOOGLE_JOBS_RESULTS_KEY = "jobs_results";

export const GoogleJobsParamsSchema = z.object({
  query: z.string().min(1),
  country: z.string().min(2).max(4).optional(),
  language: z.string().min(2).max(10).optional(),
  domain: z.string().optional(),
  uule: z.string().optional(),
  chips: z.string().optional(),
  next_page_token: z.string().optional(),
});

export type GoogleJobsParams = z.input<typeof GoogleJobsParamsSchema>;

export const GoogleJobItemSchema = z.object({
  title: z.string(),
  company_name: z.string().optional(),
  location: z.string().optional(),
  via: z.string().optional(),
  extensions: z.array(z.string()).optional(),
  apply_links: z
    .array(z.object({ title: z.string().optional(), link: z.string() }))
    .optional(),
});

export const GoogleJobsResponseSchema = z.object({
  results: z.array(GoogleJobItemSchema),
});

export type GoogleJobsData = z.infer<typeof GoogleJobsResponseSchema>;

export class GoogleJobsAdapter
  implements Adapter<GoogleJobsParams, GoogleJobsData>
{
  readonly name = "googleJobs";

  constructor(
    private readonly client: ScrapingdogClient = getScrapingdogClient(),
    private readonly enabled: boolean = loadEnv().ENABLE_GOOGLE_JOBS,
  ) {}

  isEnabled(): boolean {
    return this.enabled;
  }

  isConfigured(): boolean {
    return this.client.isConfigured();
  }

  creditsFor(): number {
    return 5;
  }

  async execute(
    rawParams: GoogleJobsParams,
    ctx?: AdapterContext,
  ): Promise<AdapterResult<GoogleJobsData>> {
    if (!this.isEnabled()) {
      return {
        ok: false,
        error: {
          code: "ADAPTER_DISABLED",
          message: "googleJobs adapter is disabled (ENABLE_GOOGLE_JOBS=false)",
          retryable: false,
        },
      };
    }

    const parsed = GoogleJobsParamsSchema.parse(rawParams);
    const res = await this.client.request<Record<string, unknown>>({
      api: this.name,
      endpoint: "/google_jobs",
      params: {
        query: parsed.query,
        country: parsed.country,
        language: parsed.language,
        domain: parsed.domain,
        uule: parsed.uule,
        chips: parsed.chips,
        next_page_token: parsed.next_page_token,
      },
      credits: this.creditsFor(),
      timeoutMs: PLAIN_TIMEOUT_MS,
      responseType: "json",
      ctx,
    });

    if (!res.ok) return res;

    const payload = res.data.payload;
    const rawArray =
      payload && typeof payload === "object"
        ? payload[GOOGLE_JOBS_RESULTS_KEY]
        : undefined;

    const validated = GoogleJobsResponseSchema.safeParse({
      results: Array.isArray(rawArray) ? rawArray : [],
    });

    if (!validated.success) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESPONSE",
          message: "Google Jobs response failed schema validation",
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
