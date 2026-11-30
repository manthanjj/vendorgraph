import { z } from "zod";
import { AccountResponseSchema } from "../../../integrations/scrapingdog/account.js";
import type { ApiSpec } from "../../types.js";

export const sdAccountSpec: ApiSpec<Record<string, never>, Record<string, unknown>> = {
  id: "sd.account",
  name: "Scrapingdog Account API",
  provider: "scrapingdog",
  category: "other",
  capabilities: ["account_usage"],
  description: "Check Scrapingdog credit usage and account limits",
  docsUrl: "https://docs.scrapingdog.com/account-api",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/account",
  auth: "query_api_key",
  input: z.object({}),
  sampleInput: {},
  creditCost: () => 0,
  output: AccountResponseSchema,
  normalize: (data) => [
    {
      kind: "profile",
      data,
    },
  ],
  timeoutMs: 30_000,
  maxRetries: 2,
  responseType: "json",
  inScope: true,
};
