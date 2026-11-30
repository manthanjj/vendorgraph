import fs from "node:fs";
import path from "node:path";
import type { AxiosInstance, AxiosResponse } from "axios";
import type OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DnsAdapter, type DnsResolverLike } from "../src/integrations/dns/dns.js";
import { OpenAIAdapter } from "../src/integrations/openai/client.js";
import {
  type ApiRequestLogInput,
  type ApiRequestStore,
  ScrapingdogClient,
} from "../src/integrations/scrapingdog/client.js";
import { CompanyProfileAdapter } from "../src/integrations/scrapingdog/company-profile.js";
import { GoogleJobsAdapter } from "../src/integrations/scrapingdog/google-jobs.js";
import { GoogleNewsAdapter } from "../src/integrations/scrapingdog/google-news.js";
import { GoogleSearchAdapter } from "../src/integrations/scrapingdog/google-search.js";
import {
  buildWaybackRawUrl,
  WaybackCdxAdapter,
} from "../src/integrations/wayback/cdx.js";

class MemoryStore implements ApiRequestStore {
  readonly entries: ApiRequestLogInput[] = [];
  async record(entry: ApiRequestLogInput): Promise<string> {
    this.entries.push(entry);
    return `req_${this.entries.length}`;
  }
}

function makeAxiosResponse<T>(data: T, status = 200): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: "OK",
    headers: {},
    config: {} as AxiosResponse["config"],
  };
}

describe("Stage 4 part 2 adapters", () => {
  it("parses real Wayback CDX fixture and builds id_ raw archive URLs", async () => {
    const fixturePath = path.resolve(
      import.meta.dirname,
      "fixtures/live/wayback-cdx.json",
    );
    const fixtureData = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
    const getMock = vi.fn().mockResolvedValue(makeAxiosResponse(fixtureData));

    const cdx = new WaybackCdxAdapter(
      { get: getMock } as unknown as AxiosInstance,
      async () => {},
    );
    const res = await cdx.execute({ url: "example.com", limit: 3 });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.captures).toHaveLength(3);
      expect(res.data.captures[0]!.timestamp).toBe("20020120142510");
      expect(res.data.captures[0]!.archiveRawUrl).toBe(
        buildWaybackRawUrl("20020120142510", "http://example.com:80/"),
      );
      expect(res.meta.credits).toBe(0);
    }
  });

  it("parses real DNS fixture and ignores ENODATA/ENOTFOUND", async () => {
    const fixturePath = path.resolve(import.meta.dirname, "fixtures/live/dns.json");
    const fixtureData = JSON.parse(fs.readFileSync(fixturePath, "utf8")) as {
      txt: string[][];
      mx: Array<{ exchange: string; priority: number }>;
      cname: string[];
    };

    const resolver: DnsResolverLike = {
      resolveTxt: vi.fn().mockImplementation(async (host: string) => {
        if (host === "example.com") return fixtureData.txt;
        const err = new Error("ENODATA") as Error & { code?: string };
        err.code = "ENODATA";
        throw err;
      }),
      resolveMx: vi.fn().mockImplementation(async (host: string) => {
        if (host === "example.com") return fixtureData.mx;
        return [];
      }),
      resolveCname: vi.fn().mockResolvedValue([]),
    };

    const dns = new DnsAdapter(resolver);
    const res = await dns.execute({ domain: "example.com" });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.domain).toBe("example.com");
      expect(res.data.records).toEqual([
        { host: "example.com", type: "TXT", value: "v=spf1 -all" },
        {
          host: "example.com",
          type: "TXT",
          value: "_k2n1y4vw3qtb4skdx9e7dxt97qrmmq9",
        },
        { host: "example.com", type: "MX", value: "", priority: 0 },
      ]);
    }
  });

  it("validates GoogleSearchAdapter and GoogleNewsAdapter with mocked HTTP", async () => {
    const store = new MemoryStore();
    const getMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeAxiosResponse({
          organic_results: [
            {
              title: "Razorpay Checkout",
              link: "https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/",
              rank: 1,
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeAxiosResponse({
          news_results: [
            {
              title: "Polyfill.io supply chain attack",
              link: "https://example.org/news/polyfill",
              source: "Example News",
              date: "2024-06-26T00:00:00Z",
              rank: 1,
            },
          ],
        }),
      );

    const client = new ScrapingdogClient({
      apiKey: "k1",
      http: { get: getMock } as unknown as AxiosInstance,
      store,
    });

    const search = new GoogleSearchAdapter(client);
    const searchRes = await search.execute({ query: "checkout.razorpay.com" });
    expect(searchRes.ok).toBe(true);
    if (searchRes.ok) {
      expect(searchRes.data.organic_results).toHaveLength(1);
      expect(searchRes.meta.credits).toBe(5);
    }

    const news = new GoogleNewsAdapter(client);
    const newsRes = await news.execute({ query: "polyfill.io when:1y" });
    expect(newsRes.ok).toBe(true);
    if (newsRes.ok) {
      expect(newsRes.data.results).toHaveLength(1);
      expect(newsRes.meta.credits).toBe(5);
    }
  });

  it("returns ADAPTER_DISABLED for googleJobs and companyProfile when disabled", async () => {
    const client = new ScrapingdogClient({ apiKey: "k1" });
    const jobs = new GoogleJobsAdapter(client, false);
    const profile = new CompanyProfileAdapter(client, false);

    const jobsRes = await jobs.execute({ query: "razorpay" });
    expect(jobsRes.ok).toBe(false);
    if (!jobsRes.ok) expect(jobsRes.error.code).toBe("ADAPTER_DISABLED");

    const profileRes = await profile.execute({ id: "razorpay" });
    expect(profileRes.ok).toBe(false);
    if (!profileRes.ok) expect(profileRes.error.code).toBe("ADAPTER_DISABLED");
  });

  it("handles OpenAIAdapter disabled, refusal, incomplete, and valid responses", async () => {
    const TestSchema = z.object({ label: z.string() });

    const disabled = new OpenAIAdapter({ apiKey: "" });
    const disabledRes = await disabled.parseStructured({
      role: "classify",
      schemaName: "test",
      schema: TestSchema,
      systemPrompt: "sys",
      userPrompt: "usr",
    });
    expect(disabledRes.ok).toBe(false);
    if (!disabledRes.ok) expect(disabledRes.error.code).toBe("ADAPTER_DISABLED");

    const parseMock = vi
      .fn()
      .mockResolvedValueOnce({
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
        output: [],
      })
      .mockResolvedValueOnce({
        status: "completed",
        output: [
          {
            type: "message",
            content: [{ type: "refusal", refusal: "Cannot comply" }],
          },
        ],
      })
      .mockResolvedValueOnce({
        status: "completed",
        output: [],
        output_parsed: { label: "Razorpay" },
      });

    const openai = new OpenAIAdapter({
      apiKey: "sk-test",
      client: { responses: { parse: parseMock } } as unknown as OpenAI,
    });

    const incompleteRes = await openai.parseStructured({
      role: "classify",
      schemaName: "test",
      schema: TestSchema,
      systemPrompt: "sys",
      userPrompt: "usr",
    });
    expect(incompleteRes.ok).toBe(false);
    if (!incompleteRes.ok) expect(incompleteRes.error.code).toBe("UPSTREAM_ERROR");

    const refusalRes = await openai.parseStructured({
      role: "classify",
      schemaName: "test",
      schema: TestSchema,
      systemPrompt: "sys",
      userPrompt: "usr",
    });
    expect(refusalRes.ok).toBe(false);
    if (!refusalRes.ok) expect(refusalRes.error.code).toBe("INVALID_RESPONSE");

    const okRes = await openai.parseStructured({
      role: "explain",
      schemaName: "test",
      schema: TestSchema,
      systemPrompt: "sys",
      userPrompt: "usr",
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) expect(okRes.data).toEqual({ label: "Razorpay" });
  });
});
