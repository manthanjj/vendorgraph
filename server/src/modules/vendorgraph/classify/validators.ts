import type { CatalogProviderCategory } from "../catalog/matcher.js";

export const VALID_PROVIDER_CATEGORIES = new Set<CatalogProviderCategory>([
  "PAYMENTS",
  "KYC_IDENTITY",
  "ANALYTICS",
  "TAG_MANAGER",
  "ADVERTISING",
  "CUSTOMER_SUPPORT",
  "MARKETING",
  "CDN_CLOUD",
  "MONITORING",
  "BOT_PROTECTION",
  "FONTS_MAPS",
  "COMMUNICATIONS",
  "AUTH",
  "OTHER",
]);

export interface RawLlmClassificationItem {
  domainId: string;
  providerName: string | null;
  category: string;
  isFirstParty: boolean;
  confidence: number;
  rationale: string;
}

export interface ValidatedLlmClassificationItem {
  domainId: string;
  providerName: string;
  category: CatalogProviderCategory;
  isFirstParty: boolean;
  confidence: number;
  rationale: string;
}

export interface ValidationReport {
  accepted: ValidatedLlmClassificationItem[];
  rejected: Array<{ domainId: string; reason: string }>;
  candidateDomainIds: string[];
}

export function validateLlmClassification(
  rawItems: RawLlmClassificationItem[],
  sentDomainIds: Set<string>,
): ValidationReport {
  const accepted: ValidatedLlmClassificationItem[] = [];
  const rejected: Array<{ domainId: string; reason: string }> = [];
  const seenSentIds = new Set<string>();

  for (const item of rawItems) {
    if (!sentDomainIds.has(item.domainId)) {
      rejected.push({
        domainId: item.domainId,
        reason: "INVENTED_DOMAIN_ID",
      });
      continue;
    }

    if (seenSentIds.has(item.domainId)) {
      rejected.push({
        domainId: item.domainId,
        reason: "DUPLICATE_DOMAIN_ID",
      });
      continue;
    }

    if (!VALID_PROVIDER_CATEGORIES.has(item.category as CatalogProviderCategory)) {
      rejected.push({
        domainId: item.domainId,
        reason: "INVALID_CATEGORY",
      });
      continue;
    }

    if (
      typeof item.confidence !== "number" ||
      Number.isNaN(item.confidence) ||
      item.confidence < 0 ||
      item.confidence > 1
    ) {
      rejected.push({
        domainId: item.domainId,
        reason: "INVALID_CONFIDENCE",
      });
      continue;
    }

    if (typeof item.rationale !== "string" || item.rationale.length > 200) {
      rejected.push({
        domainId: item.domainId,
        reason: "RATIONALE_TOO_LONG",
      });
      continue;
    }

    const name = item.providerName?.trim() ?? "";
    if (!name || name.toLowerCase() === "unknown" || name.length > 120) {
      seenSentIds.add(item.domainId);
      rejected.push({
        domainId: item.domainId,
        reason: "UNKNOWN_PROVIDER",
      });
      continue;
    }

    seenSentIds.add(item.domainId);
    accepted.push({
      domainId: item.domainId,
      providerName: name,
      category: item.category as CatalogProviderCategory,
      isFirstParty: item.isFirstParty,
      confidence: item.confidence,
      rationale: item.rationale,
    });
  }

  const acceptedIds = new Set(accepted.map((a) => a.domainId));
  const candidateDomainIds = [...sentDomainIds].filter(
    (id) => !acceptedIds.has(id),
  );

  return {
    accepted,
    rejected,
    candidateDomainIds,
  };
}
