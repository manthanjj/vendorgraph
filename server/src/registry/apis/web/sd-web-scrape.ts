import { z } from "zod";
import { ScrapeParamsSchema } from "../../../integrations/scrapingdog/scrape.js";
import type { ApiSpec } from "../../types.js";

export const sdWebScrapeSpec: ApiSpec<
  z.input<typeof ScrapeParamsSchema>,
  string
> = {
  id: "sd.web_scrape",
  name: "Scrapingdog Web Scraping API",
  provider: "scrapingdog",
  category: "web",
  capabilities: ["page_fetch", "official_site"],
  description: "Fetch raw HTML of a web page with optional JS rendering or proxy",
  docsUrl: "https://docs.scrapingdog.com/web-scraping-api",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/scrape",
  auth: "query_api_key",
  input: ScrapeParamsSchema,
  sampleInput: { url: "https://example.com", dynamic: false },
  creditCost: (input) => {
    const dynamic = input.dynamic ?? false;
    const premium = input.premium ?? false;
    if (dynamic && premium) return 25;
    if (premium) return 10;
    if (dynamic) return 5;
    if (input.country) return 10;
    return 1;
  },
  output: z.string(),
  normalize: (html, ctx) => [
    {
      kind: "page",
      data: {
        bytes: Buffer.byteLength(html, "utf8"),
        snippet: html.slice(0, 500),
      },
      publishedAt: ctx.retrievedAt.toISOString(),
    },
  ],
  timeoutMs: 30_000,
  maxRetries: 3,
  responseType: "html",
  inScope: true,
};
