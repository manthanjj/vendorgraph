import { z } from "zod";
import {
  COMPANY_PROFILE_CREDITS,
  CompanyProfileResponseSchema,
} from "../../../integrations/scrapingdog/company-profile.js";
import type { ApiSpec } from "../../types.js";

const LinkedInCompanyInputSchema = z.object({
  type: z.literal("company").default("company"),
  id: z.string().min(1),
});

export const sdLinkedInCompanySpec: ApiSpec<
  z.input<typeof LinkedInCompanyInputSchema>,
  z.infer<typeof CompanyProfileResponseSchema>
> = {
  id: "sd.linkedin_company",
  name: "Scrapingdog LinkedIn Company Profile API",
  provider: "scrapingdog",
  category: "social",
  capabilities: ["company_profile"],
  description: "Fetch LinkedIn company profile details by company slug/id",
  docsUrl: "https://docs.scrapingdog.com/linkedin-scraper-api",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/profile",
  auth: "query_api_key",
  input: LinkedInCompanyInputSchema,
  sampleInput: { type: "company", id: "razorpay" },
  creditCost: () => COMPANY_PROFILE_CREDITS,
  creditCostUnverified: true,
  output: CompanyProfileResponseSchema,
  normalize: (data) => [
    {
      kind: "profile",
      entityName: typeof data.company_name === "string" ? data.company_name : undefined,
      data,
    },
  ],
  timeoutMs: 30_000,
  maxRetries: 2,
  responseType: "json",
  inScope: true,
};
