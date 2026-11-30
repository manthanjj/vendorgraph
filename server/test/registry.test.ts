import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALL_SPECS,
  getSpec,
  listForPlanner,
  listSpecs,
} from "../src/registry/index.js";
import {
  computeMaturity,
  hasLiveFixtureForSpec,
} from "../src/registry/maturity.js";

describe("Registry specs, maturity gates, and reliability snapshot", () => {
  it("loads all 36 specs with unique IDs and valid sampleInputs", () => {
    const specs = listSpecs();
    expect(specs).toHaveLength(36);
    const ids = new Set(specs.map((s) => s.id));
    expect(ids.size).toBe(36);

    for (const spec of ALL_SPECS) {
      const parsed = spec.input.safeParse(spec.sampleInput);
      expect(parsed.success, `sampleInput failed for ${spec.id}`).toBe(true);
      expect(spec.creditCost(spec.sampleInput)).toBeGreaterThanOrEqual(0);
      expect(spec.docsUrl).toMatch(/^https:\/\//);
      expect(spec.checkedAt).toMatch(/^2026-(?:11-30|12-01)$/);
    }
  });

  it("exposes planner summaries via listForPlanner()", () => {
    const plannerList = listForPlanner();
    expect(plannerList.length).toBe(36);
    expect(plannerList.some((p) => p.id === "sd.bing_search")).toBe(true);
    expect(plannerList.some((p) => p.id === "sd.blinkit_search")).toBe(true);
    expect(plannerList.some((p) => p.id === "sd.google_finance")).toBe(true);
  });

  it("computes maturity gates accurately from fixtures and DB signals", () => {
    const dnsSpec = getSpec("dns.lookup")!;
    expect(hasLiveFixtureForSpec("dns.lookup")).toBe(true);
    expect(
      computeMaturity(dnsSpec, { hasLiveFixture: true }),
    ).toBe("TESTED");

    const now = new Date("2026-11-30T22:00:00Z");
    expect(
      computeMaturity(dnsSpec, {
        hasLiveFixture: true,
        lastSmokeAt: new Date("2026-11-30T20:00:00Z"),
        now,
      }),
    ).toBe("LIVE_VERIFIED");

    expect(
      computeMaturity(dnsSpec, {
        hasLiveFixture: true,
        lastSmokeAt: new Date("2026-11-30T20:00:00Z"),
        usedByPlaybook: true,
        totalCalls: 12,
        successRate: 0.95,
        hasBreakerAndFallback: true,
        now,
      }),
    ).toBe("PRODUCTION_READY");

    const blinkitSpec = getSpec("sd.blinkit_search")!;
    expect(
      computeMaturity(blinkitSpec, { hasLiveFixture: false }),
    ).toBe("IMPLEMENTED");
  });

  it("contains seeded provider-status.snapshot.json with 17 readings", () => {
    const snapPath = path.resolve(
      import.meta.dirname,
      "../src/registry/provider-status.snapshot.json",
    );
    const parsed = JSON.parse(fs.readFileSync(snapPath, "utf8")) as {
      readings: Array<{ page: string; sourceUrl: string }>;
    };
    expect(parsed.readings).toHaveLength(17);
    expect(parsed.readings[0]?.sourceUrl).toContain(
      "https://www.scrapingdog.com/status/apis/",
    );
  });
});
