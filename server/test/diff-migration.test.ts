import { describe, expect, it } from "vitest";
import {
  computeSnapshotDiffs,
  type SnapshotForDiff,
} from "../src/modules/vendorgraph/changes/diff.js";
import { detectPossibleMigrations } from "../src/modules/vendorgraph/changes/migration.js";
import { pickNearestArchivedCaptures } from "../src/modules/vendorgraph/investigation/runner.js";

function snap(
  id: string,
  capturedAt: string,
  fetchOk: boolean,
  providers: Array<{ id: string; name: string; category: string; hosts: string[] }>,
): SnapshotForDiff {
  const map = new Map();
  for (const p of providers) {
    map.set(p.id, {
      providerId: p.id,
      providerName: p.name,
      category: p.category,
      hostnames: new Set(p.hosts),
    });
  }
  return {
    id,
    pageType: "HOMEPAGE",
    capturedAt: new Date(capturedAt),
    fetchOk,
    providers: map,
  };
}

describe("VendorGraph Stage 10 (diff, migration, history capture selection)", () => {
  it("never produces REMOVED from a failed snapshot", () => {
    const s1 = snap("s1", "2026-01-01T00:00:00Z", true, [
      { id: "p_gtm", name: "Google Tag Manager", category: "TAG_MANAGER", hosts: ["www.googletagmanager.com"] },
    ]);
    const s2Failed = snap("s2", "2026-06-01T00:00:00Z", false, []);
    const s3 = snap("s3", "2026-11-01T00:00:00Z", true, [
      { id: "p_gtm", name: "Google Tag Manager", category: "TAG_MANAGER", hosts: ["www.googletagmanager.com"] },
    ]);

    const diffs = computeSnapshotDiffs([s1, s2Failed, s3]);
    expect(diffs).toHaveLength(0);
  });

  it("detects ADDED, REMOVED, CHANGED and Possible migration at confidence 0.4", () => {
    const s1 = snap("s1", "2026-01-01T00:00:00Z", true, [
      { id: "p_fresh", name: "Freshchat", category: "CUSTOMER_SUPPORT", hosts: ["wchat.freshchat.com"] },
      { id: "p_cf", name: "Cloudflare", category: "CDN_CLOUD", hosts: ["cdn.cloudflare.com"] },
    ]);
    const s2 = snap("s2", "2026-11-01T00:00:00Z", true, [
      { id: "p_intercom", name: "Intercom", category: "CUSTOMER_SUPPORT", hosts: ["widget.intercom.io"] },
      { id: "p_cf", name: "Cloudflare", category: "CDN_CLOUD", hosts: ["cdnjs.cloudflare.com"] },
    ]);

    const diffs = computeSnapshotDiffs([s1, s2]);
    expect(diffs.find((d) => d.type === "REMOVED")?.providerName).toBe("Freshchat");
    expect(diffs.find((d) => d.type === "ADDED")?.providerName).toBe("Intercom");
    expect(diffs.find((d) => d.type === "CHANGED")?.providerName).toBe("Cloudflare");

    const migrations = detectPossibleMigrations(diffs);
    expect(migrations).toHaveLength(1);
    expect(migrations[0]?.hypothesis).toBe("Possible migration from Freshchat to Intercom");
    expect(migrations[0]?.confidence).toBe(0.4);
  });

  it("does not create migration when multiple providers are removed in the same category", () => {
    const s1 = snap("s1", "2026-01-01T00:00:00Z", true, [
      { id: "p1", name: "A", category: "ANALYTICS", hosts: ["a.com"] },
      { id: "p2", name: "B", category: "ANALYTICS", hosts: ["b.com"] },
    ]);
    const s2 = snap("s2", "2026-11-01T00:00:00Z", true, [
      { id: "p3", name: "C", category: "ANALYTICS", hosts: ["c.com"] },
    ]);

    const diffs = computeSnapshotDiffs([s1, s2]);
    expect(detectPossibleMigrations(diffs)).toHaveLength(0);
  });

  it("picks Wayback captures nearest to 180 and 365 days ago with id_ URLs", () => {
    const now = new Date("2026-11-30T00:00:00Z");
    const rows = [
      ["timestamp", "original", "statuscode", "digest"],
      ["20251201000000", "https://groww.in/", "200", "D1"], // ~364d ago
      ["20260603000000", "https://groww.in/", "200", "D2"], // ~180d ago
      ["20261101000000", "https://groww.in/", "200", "D3"], // ~29d ago
    ];

    const picked = pickNearestArchivedCaptures(rows, now);
    expect(picked.map((p) => p.timestamp)).toEqual([
      "20260603000000",
      "20251201000000",
    ]);
    expect(picked[0]?.archiveUrl).toBe(
      "https://web.archive.org/web/20260603000000id_/https://groww.in/",
    );
  });
});
