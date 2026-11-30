import type { VgRelationshipClass } from "./confidence.js";

export interface BlastRadiusRelationshipInput {
  companyId: string;
  companyName: string;
  companyDomain: string;
  providerId: string;
  class: VgRelationshipClass;
  confidence: number;
  evidences: Array<{ observedAt: Date }>;
}

export interface BlastRadiusCompanyHit {
  companyId: string;
  companyName: string;
  companyDomain: string;
  class: VgRelationshipClass;
  confidence: number;
  firstObservedAt: string;
  lastObservedAt: string;
  evidenceCount: number;
}

export interface BlastRadiusResult {
  providerId: string;
  window: { from: string | null; to: string | null };
  totalCompanies: number;
  byClass: Partial<Record<VgRelationshipClass, BlastRadiusCompanyHit[]>>;
}

export function computeBlastRadius(
  providerId: string,
  relationships: BlastRadiusRelationshipInput[],
  window?: { from?: Date; to?: Date },
): BlastRadiusResult {
  const fromMs = window?.from?.getTime();
  const toMs = window?.to?.getTime();

  const byClass: Partial<Record<VgRelationshipClass, BlastRadiusCompanyHit[]>> =
    {};
  const uniqueCompanies = new Set<string>();

  for (const rel of relationships) {
    if (rel.providerId !== providerId) continue;

    const matching = rel.evidences.filter((ev) => {
      const t = ev.observedAt.getTime();
      if (fromMs !== undefined && t < fromMs) return false;
      if (toMs !== undefined && t > toMs) return false;
      return true;
    });

    if (matching.length === 0) continue;

    const sortedTimes = matching
      .map((m) => m.observedAt.getTime())
      .sort((a, b) => a - b);

    uniqueCompanies.add(rel.companyId);
    const hit: BlastRadiusCompanyHit = {
      companyId: rel.companyId,
      companyName: rel.companyName,
      companyDomain: rel.companyDomain,
      class: rel.class,
      confidence: rel.confidence,
      firstObservedAt: new Date(sortedTimes[0]!).toISOString(),
      lastObservedAt: new Date(sortedTimes[sortedTimes.length - 1]!).toISOString(),
      evidenceCount: matching.length,
    };

    const arr = byClass[rel.class] ?? [];
    arr.push(hit);
    byClass[rel.class] = arr;
  }

  return {
    providerId,
    window: {
      from: window?.from?.toISOString() ?? null,
      to: window?.to?.toISOString() ?? null,
    },
    totalCompanies: uniqueCompanies.size,
    byClass,
  };
}
