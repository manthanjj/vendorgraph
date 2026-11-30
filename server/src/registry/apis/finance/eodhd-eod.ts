import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  symbol: z.string().min(1).default("TATAMOTORS.NSE"),
  from: z.string().optional(),
  to: z.string().optional(),
  period: z.enum(["d", "w", "m"]).default("d"),
  fmt: z.literal("json").default("json"),
});

const EodBarSchema = z.object({
  date: z.string(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  adjusted_close: z.number().optional(),
  volume: z.number().optional(),
});

const OutputSchema = z.array(EodBarSchema);

export const eodhdEodSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "eodhd.eod_history",
  name: "EODHD Historical Daily Prices",
  provider: "eodhd",
  category: "finance",
  capabilities: ["price_history", "quote"],
  description:
    "End-of-day historical stock prices (research only; delayed/EOD data)",
  docsUrl: "https://eodhd.com/financial-apis/api-for-historical-data-and-volumes",
  checkedAt: "2026-11-30",
  method: "GET",
  baseUrl: "https://eodhd.com",
  endpoint: "/api/eod/{symbol}",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { symbol: "TATAMOTORS.NSE", period: "d", fmt: "json" },
  creditCost: () => 0,
  output: OutputSchema,
  normalize: (bars) =>
    bars.map((b) => ({
      kind: "quote",
      publishedAt: b.date,
      data: {
        ...b,
        disclosure:
          "End-of-day historical data only; not real-time and not investment advice.",
      },
    })),
  timeoutMs: 20_000,
  maxRetries: 2,
  responseType: "json",
  inScope: true,
};
