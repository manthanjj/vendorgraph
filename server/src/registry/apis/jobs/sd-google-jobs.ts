import { z } from "zod";
import {
  GOOGLE_JOBS_RESULTS_KEY,
  GoogleJobItemSchema,
  GoogleJobsParamsSchema,
} from "../../../integrations/scrapingdog/google-jobs.js";
import type { ApiSpec } from "../../types.js";

export const sdGoogleJobsSpec: ApiSpec<
  z.input<typeof GoogleJobsParamsSchema>,
  Record<string, unknown>
> = {
  id: "sd.google_jobs",
  name: "Scrapingdog Google Jobs API",
  provider: "scrapingdog",
  category: "jobs",
  capabilities: ["jobs"],
  description: "Google Jobs listings with company name, location, and apply links",
  docsUrl: "https://docs.scrapingdog.com/google-jobs-api",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/google_jobs",
  auth: "query_api_key",
  input: GoogleJobsParamsSchema,
  sampleInput: { query: "Razorpay", country: "in" },
  creditCost: () => 5,
  output: z.record(z.unknown()),
  normalize: (payload) => {
    const rawArr = payload[GOOGLE_JOBS_RESULTS_KEY];
    if (!Array.isArray(rawArr)) return [];
    const records = [];
    for (const item of rawArr) {
      const parsed = GoogleJobItemSchema.safeParse(item);
      if (parsed.success) {
        records.push({
          kind: "job" as const,
          title: parsed.data.title,
          entityName: parsed.data.company_name,
          url: parsed.data.apply_links?.[0]?.link,
          data: {
            location: parsed.data.location,
            via: parsed.data.via,
            extensions: parsed.data.extensions,
          },
        });
      }
    }
    return records;
  },
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
