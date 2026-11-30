import { describe, expect, it } from "vitest";
import {
  type BlastRadiusRelationshipInput,
  computeBlastRadius,
} from "../src/modules/vendorgraph/graph/blast-radius.js";
import { computeCategoryConcentration } from "../src/modules/vendorgraph/graph/concentration.js";
import {
  computeSharedProviders,
  type RelationshipForAnalytics,
} from "../src/modules/vendorgraph/graph/shared-providers.js";

describe("VendorGraph Stages 11 & 12 analytics", () => {
  it("computes shared providers (2+ companies) and category concentration / HHI", () => {
    const rels: RelationshipForAnalytics[] = [
      {
        companyId: "c1",
        companyName: "Razorpay",
        companyDomain: "razorpay.com",
        providerId: "p_cf",
        providerName: "Cloudflare",
        category: "CDN_CLOUD",
        class: "OBSERVED_TECHNICAL",
        confidence: 0.95,
        firstSeenAt: new Date("2026-01-01T00:00:00Z"),
        lastSeenAt: new Date("2026-11-01T00:00:00Z"),
      },
      {
        companyId: "c2",
        companyName: "Cashfree",
        companyDomain: "cashfree.com",
        providerId: "p_cf",
        providerName: "Cloudflare",
        category: "CDN_CLOUD",
        class: "OBSERVED_TECHNICAL",
        confidence: 0.95,
        firstSeenAt: new Date("2026-02-01T00:00:00Z"),
        lastSeenAt: new Date("2026-11-01T00:00:00Z"),
      },
      {
        companyId: "c2",
        companyName: "Cashfree",
        companyDomain: "cashfree.com",
        providerId: "p_aws",
        providerName: "AWS",
        category: "CDN_CLOUD",
        class: "OBSERVED_DNS",
        confidence: 0.8,
        firstSeenAt: new Date("2026-02-01T00:00:00Z"),
        lastSeenAt: new Date("2026-11-01T00:00:00Z"),
      },
    ];

    const shared = computeSharedProviders(rels);
    expect(shared).toHaveLength(1);
    expect(shared[0]?.providerName).toBe("Cloudflare");
    expect(shared[0]?.companyCount).toBe(2);
    expect(shared[0]?.countsByClass.OBSERVED_TECHNICAL).toBe(2);

    const conc = computeCategoryConcentration(rels, 2);
    expect(conc).toHaveLength(1);
    expect(conc[0]?.category).toBe("CDN_CLOUD");
    // Cloudflare share = 2/2 = 1.0, AWS share = 1/2 = 0.5 -> HHI = 1.0^2 + 0.5^2 = 1.25
    expect(conc[0]?.herfindahlIndex).toBe(1.25);
    expect(conc[0]?.providers[0]?.share).toBe(1);
    expect(conc[0]?.providers[1]?.share).toBe(0.5);
  });

  it("computes blast radius with and without a date window", () => {
    const inputs: BlastRadiusRelationshipInput[] = [
      {
        companyId: "c1",
        companyName: "Razorpay",
        companyDomain: "razorpay.com",
        providerId: "p_cf",
        class: "OBSERVED_TECHNICAL",
        confidence: 0.95,
        evidences: [
          { observedAt: new Date("2025-12-01T00:00:00Z") },
          { observedAt: new Date("2026-06-15T00:00:00Z") },
        ],
      },
      {
        companyId: "c2",
        companyName: "Zerodha",
        companyDomain: "zerodha.com",
        providerId: "p_cf",
        class: "OBSERVED_DNS",
        confidence: 0.8,
        evidences: [{ observedAt: new Date("2025-11-01T00:00:00Z") }],
      },
    ];

    const full = computeBlastRadius("p_cf", inputs);
    expect(full.totalCompanies).toBe(2);
    expect(full.byClass.OBSERVED_TECHNICAL?.[0]?.evidenceCount).toBe(2);
    expect(full.byClass.OBSERVED_DNS?.[0]?.companyDomain).toBe("zerodha.com");

    // Window only covering 2026-01-01..2026-12-01 excludes Zerodha's 2025-11-01 evidence
    const windowed = computeBlastRadius("p_cf", inputs, {
      from: new Date("2026-01-01T00:00:00Z"),
      to: new Date("2026-12-01T00:00:00Z"),
    });
    expect(windowed.totalCompanies).toBe(1);
    expect(windowed.byClass.OBSERVED_TECHNICAL?.[0]?.evidenceCount).toBe(1);
    expect(windowed.byClass.OBSERVED_DNS).toBeUndefined();
  });
});
