import { z } from "zod";
import type { Adapter, AdapterContext, AdapterResult } from "../adapter.js";
import {
  getScrapingdogClient,
  PLAIN_TIMEOUT_MS,
  type ScrapingdogClient,
} from "./client.js";

// Verified 2026-11-30 from https://www.scrapingdog.com/documentation/account-api/ and live /account call:
// fields include requestLimit, requestUsed, validity, concurrency_limit, pack, pack_type,
// dailyCreditLimit, dailyCreditsUsed, dailyCreditsRemaining, remainingApiCredits.
export const ACCOUNT_RESPONSE_NOTES = "VERIFIED_2026_11_30";

export const AccountResponseSchema = z.record(z.unknown());
export type AccountData = z.infer<typeof AccountResponseSchema>;

export class AccountAdapter implements Adapter<Record<string, never>, AccountData> {
  readonly name = "account";

  constructor(private readonly client: ScrapingdogClient = getScrapingdogClient()) {}

  isEnabled(): boolean {
    return true;
  }

  isConfigured(): boolean {
    return this.client.isConfigured();
  }

  creditsFor(): number {
    return 0;
  }

  async execute(
    _params: Record<string, never> = {},
    ctx?: AdapterContext,
  ): Promise<AdapterResult<AccountData>> {
    const res = await this.client.request<unknown>({
      api: this.name,
      endpoint: "/account",
      params: {},
      credits: 0,
      timeoutMs: PLAIN_TIMEOUT_MS,
      responseType: "json",
      ctx,
      skipCache: true,
    });

    if (!res.ok) return res;

    const validated = AccountResponseSchema.safeParse(res.data.payload);
    if (!validated.success) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESPONSE",
          message: "Account response failed schema validation",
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
