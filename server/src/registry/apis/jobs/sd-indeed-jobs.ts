import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z.object({
  url: z.string().url(),
});

const IndeedJobSchema = z.object({
  jobTitle: z.string(),
  jobLink: z.string().optional(),
  companyName: z.string().optional(),
  companyLocation: z.string().optional(),
  jobDescription: z.string().optional(),
  Salary: z.string().optional(),
  jobMetaData: z.array(z.string()).optional(),
  jobPosting: z.string().optional(),
});

const OutputSchema = z.array(IndeedJobSchema);

export const sdIndeedJobsSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.indeed_jobs",
  name: "Scrapingdog Indeed Scraper API",
  provider: "scrapingdog",
  category: "jobs",
  capabilities: ["jobs"],
  description: "Scrape job postings from an Indeed search URL",
  docsUrl: "https://www.scrapingdog.com/documentation/indeed-scraper-api/",
  statusUrl: "https://www.scrapingdog.com/status/apis/indeed-scraper-api/",
  checkedAt: "2026-12-01",
  method: "GET",
  endpoint: "/indeed",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: {
    url: "https://www.indeed.com/jobs?q=razorpay&l=India",
  },
  creditCost: () => 1,
  output: OutputSchema,
  normalize: (data) =>
    data.map((job) => ({
      kind: "job",
      title: job.jobTitle,
      url: job.jobLink,
      entityName: job.companyName,
      data: {
        location: job.companyLocation,
        salary: job.Salary,
        posting: job.jobPosting,
        meta: job.jobMetaData,
        description: job.jobDescription,
      },
    })),
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
