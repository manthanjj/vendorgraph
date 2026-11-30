import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  from: z.string().default("USD"),
  to: z.string().default("INR"),
});

const OutputSchema = z.object({
  amount: z.number(),
  base: z.string(),
  date: z.string(),
  rates: z.record(z.number()),
});

export const frankfurterRatesSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "frankfurter.latest",
  name: "Frankfurter Currency Rates",
  provider: "frankfurter",
  category: "finance",
  capabilities: ["quote"],
  description: "ECB reference foreign exchange rates (no API key required)",
  docsUrl: "https://frankfurter.dev/",
  checkedAt: "2026-11-30",
  method: "GET",
  baseUrl: "https://api.frankfurter.app",
  endpoint: "/latest",
  auth: "none",
  input: InputSchema,
  sampleInput: { from: "USD", to: "INR" },
  creditCost: () => 0,
  output: OutputSchema,
  normalize: (data) => [
    {
      kind: "quote",
      publishedAt: data.date,
      data,
    },
  ],
  timeoutMs: 15_000,
  maxRetries: 2,
  responseType: "json",
  inScope: true,
};
