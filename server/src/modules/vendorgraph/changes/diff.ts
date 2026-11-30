import type { CatalogProviderCategory } from "../catalog/matcher.js";
import type { VendorGraphPageType } from "../extract/page-picker.js";

export interface SnapshotProviderPresence {
  providerId: string;
  providerName: string;
  category: CatalogProviderCategory | string;
  hostnames: Set<string>;
}

export interface SnapshotForDiff {
  id: string;
  pageType: VendorGraphPageType;
  capturedAt: Date;
  fetchOk: boolean;
  providers: Map<string, SnapshotProviderPresence>;
}

export interface DiffChangeItem {
  type: "ADDED" | "REMOVED" | "CHANGED";
  providerId: string;
  providerName: string;
  category: string;
  pageType: VendorGraphPageType;
  fromSnapshotId: string;
  toSnapshotId: string;
  detectedAt: Date;
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

export function computeSnapshotDiffs(
  snapshots: SnapshotForDiff[],
): DiffChangeItem[] {
  const byPageType = new Map<VendorGraphPageType, SnapshotForDiff[]>();
  for (const snap of snapshots) {
    // Failed snapshots must never produce REMOVED or any diff
    if (!snap.fetchOk) continue;
    const list = byPageType.get(snap.pageType) ?? [];
    list.push(snap);
    byPageType.set(snap.pageType, list);
  }

  const changes: DiffChangeItem[] = [];

  for (const [pageType, list] of byPageType.entries()) {
    const sorted = [...list].sort(
      (a, b) => a.capturedAt.getTime() - b.capturedAt.getTime(),
    );

    for (let i = 1; i < sorted.length; i++) {
      const from = sorted[i - 1]!;
      const to = sorted[i]!;

      for (const [provId, toProv] of to.providers.entries()) {
        const fromProv = from.providers.get(provId);
        if (!fromProv) {
          changes.push({
            type: "ADDED",
            providerId: provId,
            providerName: toProv.providerName,
            category: toProv.category,
            pageType,
            fromSnapshotId: from.id,
            toSnapshotId: to.id,
            detectedAt: to.capturedAt,
          });
        } else if (!setsEqual(fromProv.hostnames, toProv.hostnames)) {
          changes.push({
            type: "CHANGED",
            providerId: provId,
            providerName: toProv.providerName,
            category: toProv.category,
            pageType,
            fromSnapshotId: from.id,
            toSnapshotId: to.id,
            detectedAt: to.capturedAt,
          });
        }
      }

      for (const [provId, fromProv] of from.providers.entries()) {
        if (!to.providers.has(provId)) {
          changes.push({
            type: "REMOVED",
            providerId: provId,
            providerName: fromProv.providerName,
            category: fromProv.category,
            pageType,
            fromSnapshotId: from.id,
            toSnapshotId: to.id,
            detectedAt: to.capturedAt,
          });
        }
      }
    }
  }

  return changes;
}
