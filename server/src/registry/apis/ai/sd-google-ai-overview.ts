import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  url: z.string().url(),
});

const OutputSchema = z.object({
  ai_overview: z.record(z.unknown()).optional(),
  text_blocks: z.array(z.record(z.unknown())).optional(),
  references: z.array(z.record(z.unknown())).optional(),
});

export const sdGoogleAiOverviewSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.google_ai_overview",
  name: "Scrapingdog Google AI Overview API",
  provider: "scrapingdog",
  category: "ai",
  capabilities: ["ai_overview"],
  description:
    "Fetch Google AI Overview payload from a Google Search ai_overview.url (must be treated as UNVERIFIED unless corroborated)",
  docsUrl: "https://www.scrapingdog.com/documentation/google-ai-overview-api/",
  statusUrl: "https://www.scrapingdog.com/status/apis/google-ai-overview-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/google/ai_overview",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: {
    url: "https://www.google.com/async/folsrch?gl=us&hl=en&ei=example",
  },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) => [
    {
      kind: "page",
      data: {
        sourceType: "google_ai_overview",
        requiresCorroboration: true,
        ...data,
      },
    },
  ],
  timeoutMs: 30_000,
  maxRetries: 2,
  responseType: "json",
  inScope: true,
};
