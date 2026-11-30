import fs from "node:fs";
import path from "node:path";

export type CatalogProviderCategory =
  | "PAYMENTS"
  | "KYC_IDENTITY"
  | "ANALYTICS"
  | "TAG_MANAGER"
  | "ADVERTISING"
  | "CUSTOMER_SUPPORT"
  | "MARKETING"
  | "CDN_CLOUD"
  | "MONITORING"
  | "BOT_PROTECTION"
  | "FONTS_MAPS"
  | "COMMUNICATIONS"
  | "AUTH"
  | "OTHER";

export interface CatalogEntry {
  provider: string;
  category: CatalogProviderCategory;
  website: string;
  domains: string[];
}

let cachedEntries: CatalogEntry[] | undefined;
let cachedDomainMap: Map<string, CatalogEntry> | undefined;

export function loadCatalog(): CatalogEntry[] {
  if (cachedEntries) return cachedEntries;
  const filePath = path.resolve(import.meta.dirname, "providers.json");
  const raw = fs.readFileSync(filePath, "utf8");
  cachedEntries = JSON.parse(raw) as CatalogEntry[];
  cachedDomainMap = new Map();
  for (const entry of cachedEntries) {
    for (const d of entry.domains) {
      cachedDomainMap.set(d.toLowerCase(), entry);
    }
  }
  return cachedEntries;
}

export function matchCatalogDomain(
  registrableDomain: string,
): CatalogEntry | undefined {
  if (!cachedDomainMap) {
    loadCatalog();
  }
  return cachedDomainMap!.get(registrableDomain.toLowerCase());
}

export function getCatalogDomainSet(): Set<string> {
  if (!cachedDomainMap) {
    loadCatalog();
  }
  return new Set(cachedDomainMap!.keys());
}
