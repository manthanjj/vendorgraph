import type { VgRelationshipClass } from "./confidence.js";

export interface RelationshipForAnalytics {
  companyId: string;
  companyName: string;
  companyDomain: string;
  providerId: string;
  providerName: string;
  category: string;
  class: VgRelationshipClass;
  confidence: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
}

export interface SharedProviderSummary {
  providerId: string;
  providerName: string;
  category: string;
  companyCount: number;
  countsByClass: Partial<Record<VgRelationshipClass, number>>;
}

export function computeSharedProviders(
  relationships: RelationshipForAnalytics[],
): SharedProviderSummary[] {
  const byProvider = new Map<
    string,
    {
      providerName: string;
      category: string;
      companies: Set<string>;
      countsByClass: Partial<Record<VgRelationshipClass, number>>;
    }
  >();

  for (const rel of relationships) {
    const entry = byProvider.get(rel.providerId) ?? {
      providerName: rel.providerName,
      category: rel.category,
      companies: new Set<string>(),
      countsByClass: {},
    };
    entry.companies.add(rel.companyId);
    entry.countsByClass[rel.class] = (entry.countsByClass[rel.class] ?? 0) + 1;
    byProvider.set(rel.providerId, entry);
  }

  return [...byProvider.entries()]
    .filter(([, v]) => v.companies.size >= 2)
    .map(([providerId, v]) => ({
      providerId,
      providerName: v.providerName,
      category: v.category,
      companyCount: v.companies.size,
      countsByClass: v.countsByClass,
    }))
    .sort((a, b) => b.companyCount - a.companyCount);
}
