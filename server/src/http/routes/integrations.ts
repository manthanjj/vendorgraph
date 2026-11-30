import { Router } from "express";
import type { IntegrationsResponse } from "@vendorgraph/shared";
import { DnsAdapter } from "../../integrations/dns/dns.js";
import { getOpenAIAdapter } from "../../integrations/openai/client.js";
import { AccountAdapter } from "../../integrations/scrapingdog/account.js";
import { getScrapingdogClient } from "../../integrations/scrapingdog/client.js";
import { CompanyProfileAdapter } from "../../integrations/scrapingdog/company-profile.js";
import { GoogleJobsAdapter } from "../../integrations/scrapingdog/google-jobs.js";
import { GoogleNewsAdapter } from "../../integrations/scrapingdog/google-news.js";
import { GoogleSearchAdapter } from "../../integrations/scrapingdog/google-search.js";
import { ScrapeAdapter } from "../../integrations/scrapingdog/scrape.js";
import { ScreenshotAdapter } from "../../integrations/scrapingdog/screenshot.js";
import { WaybackCdxAdapter } from "../../integrations/wayback/cdx.js";

export function createIntegrationsRouter(): Router {
  const router = Router();
  const client = getScrapingdogClient();
  const scrape = new ScrapeAdapter(client);
  const screenshot = new ScreenshotAdapter(client);
  const account = new AccountAdapter(client);
  const googleSearch = new GoogleSearchAdapter(client);
  const googleNews = new GoogleNewsAdapter(client);
  const googleJobs = new GoogleJobsAdapter(client);
  const companyProfile = new CompanyProfileAdapter(client);
  const waybackCdx = new WaybackCdxAdapter();
  const dns = new DnsAdapter();
  const openai = getOpenAIAdapter();

  router.get("/", async (_req, res) => {
    let scrapingdogUsage: IntegrationsResponse["scrapingdogUsage"] = {
      available: false,
      error: "SCRAPINGDOG_API_KEY is not configured",
    };

    if (account.isConfigured()) {
      const accountRes = await account.execute({});
      if (accountRes.ok) {
        scrapingdogUsage = {
          available: true,
          raw: accountRes.data,
        };
      } else {
        scrapingdogUsage = {
          available: false,
          error: accountRes.error.message,
        };
      }
    }

    const payload: IntegrationsResponse = {
      adapters: [
        {
          name: scrape.name,
          enabled: scrape.isEnabled(),
          configured: scrape.isConfigured(),
          creditsPerCall: "1 (plain) / 5 (JS) / 10 (premium) / 25 (JS+premium)",
          lastError: client.getLastError(scrape.name),
        },
        {
          name: screenshot.name,
          enabled: screenshot.isEnabled(),
          configured: screenshot.isConfigured(),
          creditsPerCall: 5,
          lastError: client.getLastError(screenshot.name),
        },
        {
          name: account.name,
          enabled: account.isEnabled(),
          configured: account.isConfigured(),
          creditsPerCall: 0,
          lastError: client.getLastError(account.name),
        },
        {
          name: googleSearch.name,
          enabled: googleSearch.isEnabled(),
          configured: googleSearch.isConfigured(),
          creditsPerCall: "5 (10 with mob_search)",
          lastError: client.getLastError(googleSearch.name),
        },
        {
          name: googleNews.name,
          enabled: googleNews.isEnabled(),
          configured: googleNews.isConfigured(),
          creditsPerCall: 5,
          lastError: client.getLastError(googleNews.name),
        },
        {
          name: googleJobs.name,
          enabled: googleJobs.isEnabled(),
          configured: googleJobs.isConfigured(),
          creditsPerCall: 5,
          lastError: client.getLastError(googleJobs.name),
        },
        {
          name: companyProfile.name,
          enabled: companyProfile.isEnabled(),
          configured: companyProfile.isConfigured(),
          creditsPerCall: "10 (CHECK: 10 or 50)",
          lastError: client.getLastError(companyProfile.name),
        },
        {
          name: waybackCdx.name,
          enabled: waybackCdx.isEnabled(),
          configured: waybackCdx.isConfigured(),
          creditsPerCall: 0,
          lastError: waybackCdx.getLastError(),
        },
        {
          name: dns.name,
          enabled: dns.isEnabled(),
          configured: dns.isConfigured(),
          creditsPerCall: 0,
          lastError: dns.getLastError(),
        },
        {
          name: openai.name,
          enabled: openai.isEnabled(),
          configured: openai.isConfigured(),
          creditsPerCall: 0,
          lastError: openai.getLastError(),
        },
      ],
      scrapingdogUsage,
    };

    res.json(payload);
  });

  return router;
}
