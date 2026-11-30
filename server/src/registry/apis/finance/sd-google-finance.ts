import { z } from "zod";
import type { ApiSpec } from "../../types.js";

// UNVERIFIED: Confirm exact Google Finance credit cost from live account delta
export const UNVERIFIED_FINANCE_CREDITS = 5;

const InputSchema = z.object({
  query: z.string().min(1),
  hl: z.string().default("en"),
});

const OutputSchema = z.record(z.unknown());

export const sdGoogleFinanceSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.google_finance",
  name: "Scrapingdog Google Finance API",
  provider: "scrapingdog",
  category: "finance",
  capabilities: ["quote"],
  description: "Fetch stock/index quotes and market summary from Google Finance",
  docsUrl: "https://docs.scrapingdog.com/google-finance-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/google-finance-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/google_finance",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { query: "TATAMOTORS:NSE", hl: "en" },
  creditCost: () => UNVERIFIED_FINANCE_CREDITS,
  creditCostUnverified: true,
  output: OutputSchema,
  normalize: (data) => [
    {
      kind: "quote",
      data,
    },
  ],
  timeoutMs: 30_000,
  maxRetries: 3,
  responseType: "json",
  inScope: true,
};
