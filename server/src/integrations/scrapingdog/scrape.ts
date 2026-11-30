import { z } from "zod";
import type { Adapter, AdapterContext, AdapterResult } from "../adapter.js";
import {
  getScrapingdogClient,
  JS_OR_SCREENSHOT_TIMEOUT_MS,
  PLAIN_TIMEOUT_MS,
  type ScrapingdogClient,
} from "./client.js";

// Verified 2026-11-30 from https://www.scrapingdog.com/documentation/request-customization/ and geotargeting/
export const SCRAPE_WAIT_PARAM = "wait";
export const SCRAPE_PREMIUM_PARAM = "premium";
export const SCRAPE_COUNTRY_PARAM = "country";

export const ScrapeParamsSchema = z.object({
  url: z.string().url(),
  dynamic: z.boolean().default(false),
  premium: z.boolean().optional(),
  country: z.string().min(2).max(4).optional(),
  waitMs: z.number().int().nonnegative().optional(),
});

export type ScrapeParams = z.input<typeof ScrapeParamsSchema>;

export const ScrapeResponseSchema = z.object({
  html: z.string(),
  contentType: z.string().optional(),
  bytes: z.number().int().nonnegative(),
});

export type ScrapeData = z.infer<typeof ScrapeResponseSchema>;

export class ScrapeAdapter implements Adapter<ScrapeParams, ScrapeData> {
  readonly name = "scrape";

  constructor(private readonly client: ScrapingdogClient = getScrapingdogClient()) {}

  isEnabled(): boolean {
    return true;
  }

  isConfigured(): boolean {
    return this.client.isConfigured();
  }

  creditsFor(params: ScrapeParams): number {
    const dynamic = params.dynamic ?? false;
    const premium = params.premium ?? false;
    if (dynamic && premium) return 25;
    if (premium) return 10;
    if (dynamic) return 5;
    if (params.country) return 10;
    return 1;
  }

  async execute(
    rawParams: ScrapeParams,
    ctx?: AdapterContext,
  ): Promise<AdapterResult<ScrapeData>> {
    const parsed = ScrapeParamsSchema.parse(rawParams);
    const queryParams: Record<string, string | number | boolean | undefined> = {
      url: parsed.url,
      dynamic: parsed.dynamic,
    };
    if (parsed.premium !== undefined) {
      queryParams[SCRAPE_PREMIUM_PARAM] = parsed.premium;
    }
    if (parsed.country !== undefined) {
      queryParams[SCRAPE_COUNTRY_PARAM] = parsed.country;
    }
    if (parsed.waitMs !== undefined) {
      queryParams[SCRAPE_WAIT_PARAM] = parsed.waitMs;
    }

    const res = await this.client.request<string>({
      api: this.name,
      endpoint: "/scrape",
      params: queryParams,
      credits: this.creditsFor(parsed),
      timeoutMs: parsed.dynamic ? JS_OR_SCREENSHOT_TIMEOUT_MS : PLAIN_TIMEOUT_MS,
      responseType: "text",
      ctx,
    });

    if (!res.ok) return res;

    const html = typeof res.data.payload === "string" ? res.data.payload : String(res.data.payload);
    const validated = ScrapeResponseSchema.safeParse({
      html,
      contentType: res.data.contentType,
      bytes: Buffer.byteLength(html, "utf8"),
    });

    if (!validated.success) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESPONSE",
          message: "Scrape response failed schema validation",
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
