import type { RelationshipForAnalytics } from "./shared-providers.js";

export interface ProviderShare {
  providerId: string;
  providerName: string;
  companyCount: number;
  share: number;
}

export interface CategoryConcentration {
  category: string;
  herfindahlIndex: number;
  providers: ProviderShare[];
}

export function computeCategoryConcentration(
  relationships: RelationshipForAnalytics[],
  totalCompanies: number,
): CategoryConcentration[] {
  if (totalCompanies <= 0) return [];

  const byCategory = new Map<
    string,
    Map<string, { providerName: string; companies: Set<string> }>
  >();

  for (const rel of relationships) {
    const catMap =
      byCategory.get(rel.category) ??
      new Map<string, { providerName: string; companies: Set<string> }>();
    const prov = catMap.get(rel.providerId) ?? {
      providerName: rel.providerName,
      companies: new Set<string>(),
    };
    prov.companies.add(rel.companyId);
    catMap.set(rel.providerId, prov);
    byCategory.set(rel.category, catMap);
  }

  const result: CategoryConcentration[] = [];
  for (const [category, catMap] of byCategory.entries()) {
    const providers: ProviderShare[] = [];
    let hhi = 0;

    for (const [providerId, prov] of catMap.entries()) {
      const share = prov.companies.size / totalCompanies;
      hhi += share * share;
      providers.push({
        providerId,
        providerName: prov.providerName,
        companyCount: prov.companies.size,
        share: Math.round(share * 10000) / 10000,
      });
    }

    providers.sort((a, b) => b.share - a.share);
    result.push({
      category,
      herfindahlIndex: Math.round(hhi * 10000) / 10000,
      providers,
    });
  }

  return result.sort((a, b) => b.herfindahlIndex - a.herfindahlIndex);
}
