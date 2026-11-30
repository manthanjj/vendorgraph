import { z } from "zod";
import type { ApiSpec } from "../../types.js";

// Verified 2026-11-30 via live /account delta (5 credits).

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
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) => [
    {
      kind: "quote",
      data,
    },
  ],
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
