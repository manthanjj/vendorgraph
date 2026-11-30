import type { NormalizedCollectedRecord } from "./normalize.js";

export interface ResolvedEntity {
  type: "domain" | "organization" | "product" | "place";
  name: string;
  canonicalKey: string;
  recordIds: string[];
}

export function resolveEntities(
  records: NormalizedCollectedRecord[],
): ResolvedEntity[] {
  const map = new Map<string, ResolvedEntity>();

  for (const rec of records) {
    if (rec.entityName && rec.entityName.trim().length > 0) {
      const name = rec.entityName.trim();
      const canonicalKey = name.toLowerCase().replace(/\s+/g, " ");
      const mapKey = `organization:${canonicalKey}`;
      const existing = map.get(mapKey) ?? {
        type: "organization",
        name,
        canonicalKey,
        recordIds: [],
      };
      existing.recordIds.push(rec.recordId);
      map.set(mapKey, existing);
    }

    try {
      const host = new URL(rec.url).hostname.toLowerCase().replace(/^www\./, "");
      if (host && host !== "google.com" && host !== "www.google.com") {
        const mapKey = `domain:${host}`;
        const existing = map.get(mapKey) ?? {
          type: "domain",
          name: host,
          canonicalKey: host,
          recordIds: [],
        };
        existing.recordIds.push(rec.recordId);
        map.set(mapKey, existing);
      }
    } catch {
      // ignore invalid URLs
    }
  }

  return [...map.values()];
}
