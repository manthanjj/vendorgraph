import { z } from "zod";
import { loadEnv } from "../../config/env.js";
import type { Adapter, AdapterContext, AdapterResult } from "../adapter.js";
import {
  getScrapingdogClient,
  PLAIN_TIMEOUT_MS,
  type ScrapingdogClient,
} from "./client.js";

// Verified 2026-11-30 from https://www.scrapingdog.com/documentation/company-profile-scraper/: 10 credits/request.
export const COMPANY_PROFILE_CREDITS = 10;

export const CompanyProfileParamsSchema = z.object({
  id: z.string().min(1),
});

export type CompanyProfileParams = z.input<typeof CompanyProfileParamsSchema>;

export const CompanyProfileResponseSchema = z.record(z.unknown());
export type CompanyProfileData = z.infer<typeof CompanyProfileResponseSchema>;

export class CompanyProfileAdapter
  implements Adapter<CompanyProfileParams, CompanyProfileData>
{
  readonly name = "companyProfile";

  constructor(
    private readonly client: ScrapingdogClient = getScrapingdogClient(),
    private readonly enabled: boolean = loadEnv().ENABLE_COMPANY_PROFILE,
  ) {}

  isEnabled(): boolean {
    return this.enabled;
  }

  isConfigured(): boolean {
    return this.client.isConfigured();
  }

  creditsFor(): number {
    return COMPANY_PROFILE_CREDITS;
  }

  async execute(
    rawParams: CompanyProfileParams,
    ctx?: AdapterContext,
  ): Promise<AdapterResult<CompanyProfileData>> {
    if (!this.isEnabled()) {
      return {
        ok: false,
        error: {
          code: "ADAPTER_DISABLED",
          message:
            "companyProfile adapter is disabled (ENABLE_COMPANY_PROFILE=false)",
          retryable: false,
        },
      };
    }

    const parsed = CompanyProfileParamsSchema.parse(rawParams);
    const res = await this.client.request<unknown>({
      api: this.name,
      endpoint: "/profile",
      params: {
        type: "company",
        id: parsed.id,
      },
      credits: this.creditsFor(),
      timeoutMs: PLAIN_TIMEOUT_MS,
      responseType: "json",
      ctx,
    });

    if (!res.ok) return res;

    const validated = CompanyProfileResponseSchema.safeParse(res.data.payload);
    if (!validated.success) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESPONSE",
          message: "Company Profile response failed schema validation",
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
