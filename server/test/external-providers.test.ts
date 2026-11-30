import type { AxiosInstance } from "axios";
import { describe, expect, it, vi } from "vitest";
import { PLAYBOOKS } from "../src/engine/playbooks/index.js";
import { Executor } from "../src/executor/executor.js";
import type {
  ApiRequestLogInput,
  ApiRequestStore,
  IntegrationStateStore,
} from "../src/executor/stores.js";
import { openalexWorksSpec } from "../src/registry/apis/academic/openalex-works.js";
import { semanticScholarPapersSpec } from "../src/registry/apis/academic/semantic-scholar-papers.js";
import { eodhdEodSpec } from "../src/registry/apis/finance/eodhd-eod.js";
import { frankfurterRatesSpec } from "../src/registry/apis/finance/frankfurter-rates.js";
import { nominatimGeocodeSpec } from "../src/registry/apis/local/nominatim-geocode.js";

class MemoryApiStore implements ApiRequestStore {
  readonly entries: ApiRequestLogInput[] = [];
  async record(entry: ApiRequestLogInput): Promise<string> {
    this.entries.push(entry);
    return `req_${this.entries.length}`;
  }
}

class NoopStateStore implements IntegrationStateStore {
  async recordOutcome(): Promise<void> {}
}

describe("External provider specs & safety rules", () => {
  it("disables EODHD, OpenAlex, Semantic Scholar, and Nominatim when keys/UA are missing", async () => {
    const executor = new Executor({
      store: new MemoryApiStore(),
      stateStore: new NoopStateStore(),
      providerApiKeys: {},
      nominatimUserAgent: "",
    });

    const r1 = await executor.executeSpec(eodhdEodSpec, { symbol: "TATAMOTORS.NSE" });
    const r2 = await executor.executeSpec(openalexWorksSpec, { search: "solar" });
    const r3 = await executor.executeSpec(semanticScholarPapersSpec, { query: "solar" });
    const r4 = await executor.executeSpec(nominatimGeocodeSpec, { q: "Jaipur" });

    for (const r of [r1, r2, r3, r4]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("ADAPTER_DISABLED");
    }
  });

  it("enforces Nominatim 1 req/s pacing, User-Agent, caching, and OSM attribution", async () => {
    let nowMs = 1_000_000;
    const sleeps: number[] = [];
    const getMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: [{ display_name: "Jaipur, India", lat: "26.9124", lon: "75.7873" }],
        status: 200,
        headers: {},
      })
      .mockResolvedValueOnce({
        data: [{ display_name: "Delhi, India", lat: "28.6139", lon: "77.2090" }],
        status: 200,
        headers: {},
      });

    const executor = new Executor({
      http: { get: getMock } as unknown as AxiosInstance,
      store: new MemoryApiStore(),
      stateStore: new NoopStateStore(),
      nominatimUserAgent: "VendorGraph/0.1 (research@example.org)",
      sleep: async (ms) => {
        sleeps.push(ms);
        nowMs += ms;
      },
      now: () => nowMs,
    });

    const first = await executor.executeSpec(nominatimGeocodeSpec, { q: "Jaipur" });
    expect(first.ok).toBe(true);
    if (first.ok) {
      const records = nominatimGeocodeSpec.normalize(first.data, {
        registryId: nominatimGeocodeSpec.id,
        retrievedAt: new Date(),
      });
      expect(records[0]?.data.attribution).toBe("© OpenStreetMap contributors");
    }

    // Immediate cached repeat does not hit HTTP or sleep
    const cached = await executor.executeSpec(nominatimGeocodeSpec, { q: "Jaipur" });
    expect(cached.ok).toBe(true);
    expect(getMock).toHaveBeenCalledTimes(1);

    // Distinct query 200ms later triggers 800ms sleep for 1 req/s pacing
    nowMs += 200;
    const second = await executor.executeSpec(nominatimGeocodeSpec, { q: "Delhi" });
    expect(second.ok).toBe(true);
    expect(sleeps).toEqual([800]);
    expect(getMock).toHaveBeenNthCalledWith(
      1,
      "https://nominatim.openstreetmap.org/search",
      expect.objectContaining({
        headers: { "User-Agent": "VendorGraph/0.1 (research@example.org)" },
      }),
    );
  });

  it("supports Frankfurter without key, EODHD symbol interpolation, and financial_snapshot safety rules", async () => {
    const getMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: { amount: 1, base: "USD", date: "2026-11-30", rates: { INR: 84.5 } },
        status: 200,
        headers: {},
      })
      .mockResolvedValueOnce({
        data: [
          {
            date: "2026-11-28",
            open: 800,
            high: 810,
            low: 795,
            close: 805,
            volume: 100000,
          },
        ],
        status: 200,
        headers: {},
      });

    const executor = new Executor({
      http: { get: getMock } as unknown as AxiosInstance,
      store: new MemoryApiStore(),
      stateStore: new NoopStateStore(),
      providerApiKeys: { eodhd: "eod-key" },
    });

    const fx = await executor.executeSpec(frankfurterRatesSpec, { from: "USD", to: "INR" });
    expect(fx.ok).toBe(true);
    if (fx.ok) expect(fx.data.rates.INR).toBe(84.5);

    const eod = await executor.executeSpec(eodhdEodSpec, { symbol: "TATAMOTORS.NSE" });
    expect(eod.ok).toBe(true);
    expect(getMock).toHaveBeenNthCalledWith(
      2,
      "https://eodhd.com/api/eod/TATAMOTORS.NSE",
      expect.objectContaining({
        params: expect.objectContaining({ api_token: "eod-key" }),
      }),
    );

    const finPlaybook = PLAYBOOKS.find((p) => p.id === "financial_snapshot");
    expect(finPlaybook?.safetyRules?.length).toBeGreaterThanOrEqual(2);
    expect(
      finPlaybook?.disclosures?.some((d) => d.includes("09:15–15:30 IST")),
    ).toBe(true);
  });
});
