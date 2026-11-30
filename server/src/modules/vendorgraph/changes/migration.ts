import type { VendorGraphPageType } from "../extract/page-picker.js";
import type { DiffChangeItem } from "./diff.js";

export interface MigrationHypothesis {
  fromProviderId: string;
  fromProviderName: string;
  toProviderId: string;
  toProviderName: string;
  category: string;
  pageType: VendorGraphPageType;
  fromSnapshotId: string;
  toSnapshotId: string;
  hypothesis: string;
  confidence: number;
  detectedAt: Date;
}

export function detectPossibleMigrations(
  diffs: DiffChangeItem[],
): MigrationHypothesis[] {
  const groups = new Map<
    string,
    { removed: DiffChangeItem[]; added: DiffChangeItem[] }
  >();

  for (const d of diffs) {
    if (d.type !== "REMOVED" && d.type !== "ADDED") continue;
    const key = `${d.fromSnapshotId}:${d.toSnapshotId}:${d.pageType}:${d.category}`;
    const entry = groups.get(key) ?? { removed: [], added: [] };
    if (d.type === "REMOVED") entry.removed.push(d);
    if (d.type === "ADDED") entry.added.push(d);
    groups.set(key, entry);
  }

  const hypotheses: MigrationHypothesis[] = [];
  for (const group of groups.values()) {
    if (group.removed.length === 1 && group.added.length === 1) {
      const rem = group.removed[0]!;
      const add = group.added[0]!;
      hypotheses.push({
        fromProviderId: rem.providerId,
        fromProviderName: rem.providerName,
        toProviderId: add.providerId,
        toProviderName: add.providerName,
        category: add.category,
        pageType: add.pageType,
        fromSnapshotId: add.fromSnapshotId,
        toSnapshotId: add.toSnapshotId,
        hypothesis: `Possible migration from ${rem.providerName} to ${add.providerName}`,
        confidence: 0.4,
        detectedAt: add.detectedAt,
      });
    }
  }

  return hypotheses;
}
