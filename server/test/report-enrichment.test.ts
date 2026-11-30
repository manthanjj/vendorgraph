import { describe, expect, it } from "vitest";
import {
  buildChartFromRecords,
  buildComparisonTable,
} from "../src/engine/synthesize.js";
import {
  detectRecordConflicts,
  validateClaims,
} from "../src/engine/validate-claims.js";
import {
  getEmptySectionNote,
  getSessionBanner,
} from "../../web/src/features/research/report-helpers.js";

describe("Report enrichment: conflicts, chart builder, comparison table, and banner logic", () => {
  it("detects entity field conflicts in code and marks cited claims CONFLICTING", () => {
    const records = [
      {
        recordId: "rec_1",
        sourceId: "src_1",
        url: "https://maps.google.com/gym-a",
        title: "IronCore Gym",
        kind: "listing",
        data: { title: "IronCore Gym", rating: 4.7, reviews: 120, address: "Vaishali Nagar" },
      },
      {
        recordId: "rec_2",
        sourceId: "src_2",
        url: "https://justdial.com/gym-a",
        title: "IronCore Gym",
        kind: "listing",
        data: { title: "IronCore Gym", rating: 4.1, reviews: 95, address: "Vaishali Nagar" },
      },
    ];

    const conflicts = detectRecordConflicts(records);
    expect(conflicts.some((c) => c.field === "rating" && c.entityName === "IronCore Gym")).toBe(true);

    const { accepted } = validateClaims(
      [
        {
          sectionKey: "keyFindings",
          text: "IronCore Gym has a rating of 4.7 on Maps and 4.1 on Justdial.",
          state: "OBSERVED",
          confidence: 0.85,
          evidenceRecordIds: ["rec_1", "rec_2"],
          computation: null,
        },
      ],
      records,
    );

    expect(accepted).toHaveLength(1);
    expect(accepted[0]?.state).toBe("CONFLICTING");
  });

  it("builds bar/line charts from local places, prices, and trends, returning null when no numeric data", () => {
    const placeChart = buildChartFromRecords([
      {
        recordId: "r1",
        sourceId: "s1",
        url: "https://maps.google.com/1",
        kind: "listing",
        data: { title: "Anytime Fitness", rating: 4.5, reviews: 210, address: "Vaishali Nagar" },
      },
      {
        recordId: "r2",
        sourceId: "s2",
        url: "https://maps.google.com/2",
        kind: "listing",
        data: { title: "Gold's Gym", rating: 4.3, reviews: 180, address: "Vaishali Nagar" },
      },
    ]);
    expect(placeChart).not.toBeNull();
    expect(placeChart?.type).toBe("bar");
    expect(placeChart?.series).toEqual(["rating", "reviews"]);
    expect(placeChart?.data).toHaveLength(2);

    const priceChart = buildChartFromRecords([
      {
        recordId: "p1",
        sourceId: "s1",
        url: "https://blinkit.com/salt",
        kind: "price",
        data: { platform: "Blinkit", price: 28 },
      },
    ]);
    expect(priceChart?.type).toBe("bar");
    expect(priceChart?.series).toEqual(["price"]);

    const trendChart = buildChartFromRecords([
      {
        recordId: "t1",
        sourceId: "s1",
        url: "https://trends.google.com",
        kind: "trend",
        data: {
          interest_over_time: [
            { date: "2026-10", value: 72 },
            { date: "2026-11", value: 84 },
          ],
        },
      },
    ]);
    expect(trendChart?.type).toBe("line");
    expect(trendChart?.data).toHaveLength(2);

    const emptyChart = buildChartFromRecords([
      {
        recordId: "x1",
        sourceId: "s1",
        url: "https://example.com",
        kind: "page",
        data: { snippet: "Plain text without numbers" },
      },
    ]);
    expect(emptyChart).toBeNull();
  });

  it("populates comparisonTable from place and price records", () => {
    const table = buildComparisonTable([
      {
        recordId: "r1",
        sourceId: "s1",
        url: "https://maps.google.com/1",
        kind: "listing",
        data: { title: "Anytime Fitness", rating: 4.5, reviews: 210, address: "Vaishali Nagar, Jaipur" },
      },
      {
        recordId: "p1",
        sourceId: "s2",
        url: "https://amazon.in/salt",
        kind: "price",
        data: { title: "Tata Salt 1kg", platform: "Amazon", price: 27 },
      },
    ]);

    expect(table).toHaveLength(2);
    expect(table[0]).toEqual({
      name: "Anytime Fitness",
      rating: 4.5,
      reviews: 210,
      area: "Vaishali Nagar, Jaipur",
      price: "—",
    });
    expect(table[1]).toEqual({
      name: "Tata Salt 1kg",
      rating: "—",
      reviews: "—",
      area: "Amazon",
      price: 27,
    });
  });

  it("returns green complete banner for NO_GAPS and plain-language warning banners for limits with open gaps", () => {
    expect(getSessionBanner("NO_GAPS", false)).toEqual({
      tone: "success",
      message: "Research complete",
    });
    expect(getSessionBanner("CREDIT_LIMIT", true)).toEqual({
      tone: "warning",
      message: "Stopped early: credit limit reached.",
    });
    expect(getSessionBanner("CALL_LIMIT", true)).toEqual({
      tone: "warning",
      message: "Stopped early: API call limit reached.",
    });
    expect(getSessionBanner("TIME_LIMIT", true)).toEqual({
      tone: "warning",
      message: "Stopped early: time limit reached.",
    });
    expect(getSessionBanner("ROUND_LIMIT", true)).toEqual({
      tone: "warning",
      message: "Stopped early: maximum research rounds reached.",
    });
    expect(getSessionBanner("TOKEN_LIMIT", true)).toEqual({
      tone: "warning",
      message: "Stopped early: model token limit reached.",
    });
    expect(getEmptySectionNote("scenarios", "QUICK")).toContain(
      "trend data wasn't collected in Quick mode",
    );
  });
});
