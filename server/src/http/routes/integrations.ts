import { Router } from "express";
import {
  type IntegrationsResponse,
  SmokeRequestSchema,
} from "@vendorgraph/shared";
import { type Executor, getExecutor } from "../../executor/executor.js";
import { DnsAdapter } from "../../integrations/dns/dns.js";
import { getLlmProvider } from "../../providers/llm/factory.js";
import { AccountAdapter } from "../../integrations/scrapingdog/account.js";
import {
  getScrapingdogClient,
  ScrapingdogClient,
} from "../../integrations/scrapingdog/client.js";
import { CompanyProfileAdapter } from "../../integrations/scrapingdog/company-profile.js";
import { GoogleJobsAdapter } from "../../integrations/scrapingdog/google-jobs.js";
import { GoogleNewsAdapter } from "../../integrations/scrapingdog/google-news.js";
import { GoogleSearchAdapter } from "../../integrations/scrapingdog/google-search.js";
import { ScrapeAdapter } from "../../integrations/scrapingdog/scrape.js";
import { ScreenshotAdapter } from "../../integrations/scrapingdog/screenshot.js";
import { WaybackCdxAdapter } from "../../integrations/wayback/cdx.js";
import { getSpec } from "../../registry/index.js";
import { buildEndpointDetails } from "../../registry/reliability.js";
import { sendApiError } from "../middleware/errors.js";

export function createIntegrationsRouter(
  executor: Executor = getExecutor(),
  client: ScrapingdogClient = getScrapingdogClient(),
): Router {
  const router = Router();
  const scrape = new ScrapeAdapter(client);
  const screenshot = new ScreenshotAdapter(client);
  const account = new AccountAdapter(client);
  const googleSearch = new GoogleSearchAdapter(client);
  const googleNews = new GoogleNewsAdapter(client);
  const googleJobs = new GoogleJobsAdapter(client);
  const companyProfile = new CompanyProfileAdapter(client);
  const waybackCdx = new WaybackCdxAdapter();
  const dns = new DnsAdapter();
  const llm = getLlmProvider();

  router.get("/", async (req, res, next) => {
    try {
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

      const allEndpoints = await buildEndpointDetails(executor);
      const maturityCounts: Record<string, number> = {};
      for (const ep of allEndpoints) {
        maturityCounts[ep.maturity] = (maturityCounts[ep.maturity] ?? 0) + 1;
      }

      const category =
        typeof req.query.category === "string" ? req.query.category.trim() : "";
      const maturity =
        typeof req.query.maturity === "string" ? req.query.maturity.trim() : "";
      const enabledParam =
        typeof req.query.enabled === "string" ? req.query.enabled.trim() : "";
      const usedByPlaybook =
        typeof req.query.usedByPlaybook === "string"
          ? req.query.usedByPlaybook.trim()
          : "";
      const q =
        typeof req.query.q === "string"
          ? req.query.q.trim().toLowerCase()
          : "";

      const filteredEndpoints = allEndpoints.filter((ep) => {
        if (category && ep.category !== category) return false;
        if (maturity && ep.maturity !== maturity) return false;
        if (enabledParam === "true" && !ep.state.enabled) return false;
        if (enabledParam === "false" && ep.state.enabled) return false;
        if (usedByPlaybook && !ep.usedByPlaybooks.includes(usedByPlaybook)) {
          return false;
        }
        if (
          q &&
          !ep.id.toLowerCase().includes(q) &&
          !ep.name.toLowerCase().includes(q) &&
          !ep.description.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });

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
            name: llm.name,
            enabled: llm.isEnabled(),
            configured: llm.isConfigured(),
            creditsPerCall: 0,
            lastError: llm.getLastError(),
          },
        ],
        scrapingdogUsage,
        endpoints: filteredEndpoints,
        maturityCounts,
      };

      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id", async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const endpoints = await buildEndpointDetails(executor);
      const found = endpoints.find((e) => e.id === id);
      if (!found) {
        sendApiError(res, 404, "NOT_FOUND", `Integration ${id} not found`);
        return;
      }
      res.json({ endpoint: found });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/smoke", async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const spec = getSpec(id);
      if (!spec) {
        sendApiError(res, 404, "NOT_FOUND", `Integration ${id} not found`);
        return;
      }

      const parsed = SmokeRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        sendApiError(
          res,
          400,
          "VALIDATION_ERROR",
          "Invalid smoke request body",
          parsed.error.flatten(),
        );
        return;
      }

      const estimatedCredits = spec.creditCost(spec.sampleInput);
      if (parsed.data.confirm !== true) {
        res.json({
          confirmRequired: true,
          registryId: spec.id,
          estimatedCredits,
          message: `Re-send with { "confirm": true } to execute live smoke test (${estimatedCredits} estimated credits).`,
        });
        return;
      }

      const result = await executor.executeSpec(spec, spec.sampleInput, {
        isSmoke: true,
        skipCache: true,
      });

      if (!result.ok) {
        const status = result.error.code === "ADAPTER_DISABLED" ? 503 : 502;
        sendApiError(res, status, result.error.code, result.error.message, {
          registryId: spec.id,
          estimatedCredits,
        });
        return;
      }

      const records = spec.normalize(result.data, {
        registryId: spec.id,
        retrievedAt: new Date(),
      });

      res.json({
        ok: true,
        registryId: spec.id,
        credits: result.meta.credits,
        durationMs: result.meta.durationMs,
        normalizedRecordCount: records.length,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
