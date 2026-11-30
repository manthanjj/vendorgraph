import { AxiosError, type AxiosInstance, type AxiosResponse } from "axios";
import { describe, expect, it, vi } from "vitest";
import {
  type ApiRequestLogInput,
  type ApiRequestStore,
  computeParamsHash,
  JS_OR_SCREENSHOT_TIMEOUT_MS,
  PLAIN_TIMEOUT_MS,
  ScrapingdogClient,
} from "../src/integrations/scrapingdog/client.js";
import { AccountAdapter } from "../src/integrations/scrapingdog/account.js";
import { ScrapeAdapter } from "../src/integrations/scrapingdog/scrape.js";
import { ScreenshotAdapter } from "../src/integrations/scrapingdog/screenshot.js";

class MemoryApiRequestStore implements ApiRequestStore {
  readonly entries: ApiRequestLogInput[] = [];

  async record(entry: ApiRequestLogInput): Promise<string> {
    this.entries.push(entry);
    return `req_${this.entries.length}`;
  }
}

function makeAxiosResponse<T>(
  data: T,
  status = 200,
  headers: Record<string, string> = {},
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: "OK",
    headers,
    config: {} as AxiosResponse["config"],
  };
}

function makeHttpError(status: number, message = "Request failed"): AxiosError {
  const err = new AxiosError(message);
  err.response = makeAxiosResponse({ error: message }, status);
  return err;
}

describe("ScrapingdogClient & adapters", () => {
  it("returns ADAPTER_DISABLED when SCRAPINGDOG_API_KEY is missing", async () => {
    const client = new ScrapingdogClient({ apiKey: "" });
    const scrape = new ScrapeAdapter(client);
    const res = await scrape.execute({ url: "https://example.com" });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("ADAPTER_DISABLED");
      expect(res.error.retryable).toBe(false);
    }
  });

  it("injects api_key in HTTP request and redacts it in ApiRequest logs", async () => {
    const store = new MemoryApiRequestStore();
    const getMock = vi.fn().mockResolvedValue(
      makeAxiosResponse("<html><body>Example</body></html>", 200, {
        "content-type": "text/html; charset=utf-8",
      }),
    );
    const client = new ScrapingdogClient({
      apiKey: "secret-test-key",
      http: { get: getMock } as unknown as AxiosInstance,
      store,
      sleep: async () => {},
    });

    const scrape = new ScrapeAdapter(client);
    const res = await scrape.execute(
      { url: "https://example.com", dynamic: false },
      { investigationId: "inv_1" },
    );

    expect(res.ok).toBe(true);
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledWith(
      "/scrape",
      expect.objectContaining({
        timeout: PLAIN_TIMEOUT_MS,
        params: expect.objectContaining({
          url: "https://example.com",
          dynamic: false,
          api_key: "secret-test-key",
        }),
      }),
    );

    expect(store.entries).toHaveLength(1);
    const logged = store.entries[0]!;
    expect(logged.investigationId).toBe("inv_1");
    expect(logged.ok).toBe(true);
    expect(logged.credits).toBe(1);
    expect(logged.cacheHit).toBe(false);
    expect(logged.paramsRedacted.api_key).toBe("[REDACTED]");
    expect(JSON.stringify(logged.paramsRedacted)).not.toContain(
      "secret-test-key",
    );
  });

  it("uses 24h cache keyed by sha256(api + params without key) and charges 0 credits on hit", async () => {
    let currentTime = 1_700_000_000_000;
    const store = new MemoryApiRequestStore();
    const getMock = vi
      .fn()
      .mockResolvedValue(makeAxiosResponse("<html>v1</html>", 200));

    const client = new ScrapingdogClient({
      apiKey: "k1",
      http: { get: getMock } as unknown as AxiosInstance,
      store,
      now: () => currentTime,
    });
    const scrape = new ScrapeAdapter(client);

    const first = await scrape.execute({ url: "https://example.com" });
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.meta.cacheHit).toBe(false);
      expect(first.meta.credits).toBe(1);
    }

    // 1 hour later -> cache hit
    currentTime += 60 * 60 * 1000;
    const second = await scrape.execute({ url: "https://example.com" });
    expect(second.ok).toBe(true);
    expect(getMock).toHaveBeenCalledTimes(1);
    if (second.ok) {
      expect(second.meta.cacheHit).toBe(true);
      expect(second.meta.credits).toBe(0);
    }

    // 24 hours + 1ms later -> cache expired
    currentTime += 24 * 60 * 60 * 1000 + 1;
    await scrape.execute({ url: "https://example.com" });
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it("retries 429 and 5xx with 500/1000/2000ms backoff and does not retry 400", async () => {
    const sleepDelays: number[] = [];
    const store = new MemoryApiRequestStore();
    const getMock = vi
      .fn()
      .mockRejectedValueOnce(makeHttpError(429, "Too many requests"))
      .mockRejectedValueOnce(makeHttpError(503, "Service unavailable"))
      .mockResolvedValueOnce(makeAxiosResponse("<html>ok</html>", 200));

    const client = new ScrapingdogClient({
      apiKey: "k1",
      http: { get: getMock } as unknown as AxiosInstance,
      store,
      sleep: async (ms) => {
        sleepDelays.push(ms);
      },
    });
    const scrape = new ScrapeAdapter(client);
    const res = await scrape.execute({ url: "https://example.com" });

    expect(res.ok).toBe(true);
    expect(getMock).toHaveBeenCalledTimes(3);
    expect(sleepDelays).toEqual([500, 1000]);

    // 400 should never retry
    const get400 = vi.fn().mockRejectedValue(makeHttpError(400, "Bad request"));
    const client400 = new ScrapingdogClient({
      apiKey: "k1",
      http: { get: get400 } as unknown as AxiosInstance,
      store,
      sleep: async () => {},
    });
    const res400 = await new ScrapeAdapter(client400).execute({
      url: "https://example.com",
    });
    expect(res400.ok).toBe(false);
    expect(get400).toHaveBeenCalledTimes(1);
    if (!res400.ok) {
      expect(res400.error.code).toBe("UPSTREAM_ERROR");
      expect(res400.error.retryable).toBe(false);
    }
  });

  it("handles screenshot binary responses and account JSON responses", async () => {
    const store = new MemoryApiRequestStore();
    const pngBytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]).buffer;
    const getMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeAxiosResponse(pngBytes, 200, { "content-type": "image/png" }),
      )
      .mockResolvedValueOnce(
        makeAxiosResponse({ requestUsed: 10, requestLimit: 1000 }, 200),
      );

    const client = new ScrapingdogClient({
      apiKey: "k1",
      http: { get: getMock } as unknown as AxiosInstance,
      store,
    });

    const screenshot = new ScreenshotAdapter(client);
    const shotRes = await screenshot.execute({ url: "https://example.com" });
    expect(shotRes.ok).toBe(true);
    if (shotRes.ok) {
      expect(shotRes.data.contentType).toBe("image/png");
      expect(shotRes.data.bytes).toBe(8);
      expect(shotRes.meta.credits).toBe(5);
    }
    expect(getMock).toHaveBeenNthCalledWith(
      1,
      "/screenshot",
      expect.objectContaining({
        timeout: JS_OR_SCREENSHOT_TIMEOUT_MS,
        responseType: "arraybuffer",
      }),
    );

    const account = new AccountAdapter(client);
    const acctRes = await account.execute({});
    expect(acctRes.ok).toBe(true);
    if (acctRes.ok) {
      expect(acctRes.meta.credits).toBe(0);
      expect(acctRes.data).toEqual({ requestUsed: 10, requestLimit: 1000 });
    }
  });

  it("computes deterministic paramsHash ignoring api_key", () => {
    const a = computeParamsHash("scrape", {
      url: "https://example.com",
      dynamic: false,
      api_key: "key1",
    });
    const b = computeParamsHash("scrape", {
      dynamic: false,
      url: "https://example.com",
      api_key: "key2",
    });
    expect(a.paramsHash).toBe(b.paramsHash);
  });
});
