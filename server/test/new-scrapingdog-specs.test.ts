import { describe, expect, it } from "vitest";
import { synthesizeReport } from "../src/engine/synthesize.js";
import { validateClaims } from "../src/engine/validate-claims.js";
import { getSpec } from "../src/registry/index.js";

const DOC_FIXTURES: Record<string, unknown> = {
  "sd.amazon_reviews": {
    reviews: 4,
    rating: 5,
    actual_reviews: 3,
    customer_reviews: [
      {
        user: "Amazon Customer",
        title: "Great quality",
        date: "Reviewed in India on November 10, 2026",
        rating: 5,
        review: "Fresh and well packaged.",
      },
    ],
  },
  "sd.youtube_search": {
    channel_results: [],
    video_results: [
      {
        title: "Bisleri Distributorship Guide",
        link: "https://www.youtube.com/watch?v=GOxYIfnvB-w",
        channel: { name: "BusinessIndia", verified: false },
        published_date: "1 month ago",
        views: "4,193 views",
      },
    ],
  },
  "sd.youtube_comments": {
    total_comments: 120,
    comments: [
      {
        comment_id: "Ugx56MInix",
        link: "https://www.youtube.com/watch?v=GOxYIfnvB-w&lc=Ugx56MInix",
        channel: { handle: "@viewer1" },
        published_date: "2 weeks ago",
        text: "Margin per crate is tight in summer.",
      },
    ],
  },
  "sd.google_trends_autocomplete": {
    suggestions: [
      {
        mid: "/m/02vx4",
        title: "Millet snacks",
        type: "Topic",
        link: "https://trends.google.com/trends/explore?q=millet+snacks",
      },
    ],
  },
  "sd.google_trends_trending": {
    trending_searches: [
      {
        title: "millet biscuits",
        start_timestamp: 1743336000,
        active: true,
        search_volume: 50000,
        increase_percentage: 400,
        trend_breakdown: ["millet biscuits", "healthy snacks"],
      },
    ],
  },
  "sd.blinkit_product": {
    product: {
      product_id: "1383282",
      name: "Tata Salt 1 kg",
      brand: "Tata",
      price: 28,
      mrp: 30,
      unit: "1 kg",
      in_stock: true,
    },
  },
  "sd.blinkit_listing": {
    total_results: 15,
    products: [
      {
        position: 1,
        product_id: "1383282",
        name: "Tata Salt 1 kg",
        price: 28,
      },
    ],
  },
  "sd.swiggy_instamart_product": {
    product: {
      spin_id: "9XJCBD88DO",
      name: "Tata Salt 1 kg",
      brand: "Tata",
      quantity: "1 kg",
      mrp: 30,
      offer_price: 27,
      in_stock: true,
      product_url: "https://instamart.in/p/9XJCBD88DO",
    },
  },
  "sd.flipkart_product": {
    product_results: {
      title: "Tata Salt Iodized 1 kg",
      brand: "Tata",
      price: "₹26",
      previous_price: "₹30",
      discount: "13% off",
      seller: { name: "SuperComNet", rating: "4.4" },
    },
  },
  "sd.google_ai_overview": {
    text_blocks: [{ type: "paragraph", snippet: "Bisleri offers distributorships." }],
    references: [{ title: "Bisleri", link: "https://bisleri.com" }],
  },
  "sd.indeed_jobs": [
    {
      jobTitle: "Area Sales Manager",
      jobLink: "https://www.indeed.com/viewjob?jk=abc123",
      companyName: "Bisleri International",
      companyLocation: "Jaipur, Rajasthan",
      Salary: "₹6,00,000 a year",
      jobPosting: "2 days ago",
    },
  ],
};

describe("New Scrapingdog specs, Bing fallback, and AI Overview unverified rule", () => {
  for (const [id, fixture] of Object.entries(DOC_FIXTURES)) {
    it(`validates output schema and normalizes >= 1 record for ${id}`, () => {
      const spec = getSpec(id);
      expect(spec).toBeDefined();
      const parsed = spec!.output.safeParse(fixture);
      expect(parsed.success, `Output schema failed for ${id}`).toBe(true);
      if (!parsed.success) return;
      const records = spec!.normalize(parsed.data, {
        input: spec!.sampleInput,
        retrievedAt: "2026-12-01T00:00:00Z",
      });
      expect(records.length).toBeGreaterThanOrEqual(1);
    });
  }

  it("sets sd.bing_search as the first fallback for Google Search and Light Search", () => {
    expect(getSpec("sd.google_search")?.fallbacks?.[0]).toBe("sd.bing_search");
    expect(getSpec("sd.google_search_light")?.fallbacks?.[0]).toBe("sd.bing_search");
  });

  it("forces uncorroborated AI Overview claims to UNVERIFIED in unknowns, never keyFindings", () => {
    const records = [
      {
        recordId: "rec_ai",
        sourceId: "src_ai",
        url: "https://www.google.com/async/folsrch",
        kind: "page",
        data: { sourceType: "google_ai_overview", summary: "Deposit is 500000" },
      },
    ];

    const { accepted } = validateClaims(
      [
        {
          sectionKey: "keyFindings",
          text: "Deposit is 500000 INR.",
          state: "OBSERVED",
          confidence: 0.7,
          evidenceRecordIds: ["rec_ai"],
          computation: null,
        },
      ],
      records,
    );

    expect(accepted).toHaveLength(1);
    expect(accepted[0]?.state).toBe("UNVERIFIED");
    expect(accepted[0]?.sectionKey).toBe("unknowns");

    const report = synthesizeReport({
      summary: "Summary",
      acceptedClaims: accepted.map((a, idx) => ({
        id: `c_${idx}`,
        sectionKey: a.sectionKey,
        text: a.text,
        state: a.state,
        confidence: a.confidence,
      })),
      droppedClaims: [],
      opportunities: [],
      risks: [],
      unknowns: [],
      entities: [],
      playbooks: ["universal"],
      apisCalled: [],
      gaps: [],
      creditsUsed: 5,
      stopReason: "NO_GAPS",
      records,
    });

    expect(report.keyFindings).toHaveLength(0);
    expect(report.unknowns.some((u) => u.includes("UNVERIFIED"))).toBe(true);
  });
});
