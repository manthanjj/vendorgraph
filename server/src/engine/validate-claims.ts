import type { NormalizedCollectedRecord } from "./normalize.js";
import type { DraftClaim } from "./reason.js";

export interface ValidatedClaim {
  sectionKey: string;
  text: string;
  state: DraftClaim["state"];
  confidence: number;
  evidences: Array<{ recordId: string; sourceId: string }>;
}

export interface DroppedClaim {
  text: string;
  reason: string;
}

const NUMBER_TOKEN_REGEX = /\b\d+(?:,\d{3})*(?:\.\d+)?\b/g;

function extractNumbers(text: string): string[] {
  const matches = text.match(NUMBER_TOKEN_REGEX) ?? [];
  return matches.map((m) => m.replace(/,/g, ""));
}

function extractDomain(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes("google.") && parsed.pathname === "/url") {
      const inner = parsed.searchParams.get("url") ?? parsed.searchParams.get("q");
      if (inner && inner.startsWith("http")) {
        return new URL(inner).hostname.toLowerCase().replace(/^www\./, "");
      }
    }
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function isOfficialDomain(domain: string): boolean {
  return (
    domain.endsWith(".gov") ||
    domain.endsWith(".gov.in") ||
    domain.endsWith(".nic.in") ||
    domain.endsWith(".edu") ||
    domain.endsWith(".ac.in") ||
    domain.endsWith(".org.in")
  );
}

export interface RecordConflict {
  entityName: string;
  field: string;
  values: string[];
  recordIds: string[];
}

const CONFLICT_FIELDS = [
  "rating",
  "price",
  "selling_price",
  "reviews",
  "reviewsCount",
  "address",
] as const;

function normalizeEntityNameForConflict(record: NormalizedCollectedRecord): string | null {
  const data = record.data;
  let raw: unknown;
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    raw = obj.title ?? obj.name ?? record.title;
  } else {
    raw = record.title;
  }
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ");
  return cleaned.length >= 2 ? cleaned : null;
}

export function detectRecordConflicts(
  records: NormalizedCollectedRecord[],
): RecordConflict[] {
  const byEntity = new Map<
    string,
    Array<{ recordId: string; displayName: string; data: Record<string, unknown> }>
  >();

  for (const r of records) {
    if (!r.data || typeof r.data !== "object" || Array.isArray(r.data)) continue;
    const key = normalizeEntityNameForConflict(r);
    if (!key) continue;
    const obj = r.data as Record<string, unknown>;
    const displayName = String(obj.title ?? obj.name ?? r.title ?? key).trim();
    const list = byEntity.get(key) ?? [];
    list.push({ recordId: r.recordId, displayName, data: obj });
    byEntity.set(key, list);
  }

  const conflicts: RecordConflict[] = [];
  for (const [entityKey, items] of byEntity.entries()) {
    if (items.length < 2) continue;
    const displayName = items[0]!.displayName;
    for (const field of CONFLICT_FIELDS) {
      const seen = new Map<string, string[]>();
      for (const item of items) {
        const val = item.data[field];
        if (val === undefined || val === null || val === "") continue;
        const normVal = String(val).trim().toLowerCase();
        const ids = seen.get(normVal) ?? [];
        ids.push(item.recordId);
        seen.set(normVal, ids);
      }
      if (seen.size >= 2) {
        conflicts.push({
          entityName: displayName || entityKey,
          field,
          values: [...seen.keys()],
          recordIds: [...seen.values()].flat(),
        });
      }
    }
  }

  return conflicts;
}

export function validateClaims(
  draftClaims: DraftClaim[],
  records: NormalizedCollectedRecord[],
): { accepted: ValidatedClaim[]; dropped: DroppedClaim[] } {
  const recordsById = new Map(records.map((r) => [r.recordId, r]));
  const conflicts = detectRecordConflicts(records);
  const conflictingRecordIds = new Set(conflicts.flatMap((c) => c.recordIds));
  const accepted: ValidatedClaim[] = [];
  const dropped: DroppedClaim[] = [];

  for (const claim of draftClaims) {
    const citedRecords = claim.evidenceRecordIds
      .map((id) => recordsById.get(id))
      .filter((r): r is NormalizedCollectedRecord => r !== undefined);

    if (citedRecords.length === 0) {
      dropped.push({ text: claim.text, reason: "NO_VALID_EVIDENCE_IDS" });
      continue;
    }

    if (
      claim.state === "FORECAST" &&
      !claim.sectionKey.toLowerCase().includes("scenario")
    ) {
      dropped.push({
        text: claim.text,
        reason: "FORECAST_OUTSIDE_SCENARIOS",
      });
      continue;
    }

    // Check numbers appear in cited records or claim is ESTIMATED with computation
    const numbers = extractNumbers(claim.text);
    if (numbers.length > 0) {
      const haystack = citedRecords
        .map((r) => `${r.title ?? ""} ${JSON.stringify(r.data)}`)
        .join(" ")
        .replace(/,/g, "");
      const missingNum = numbers.find((n) => !haystack.includes(n));
      if (missingNum) {
        const hasComputation =
          claim.state === "ESTIMATED" &&
          typeof claim.computation === "string" &&
          claim.computation.trim().length > 0;
        if (!hasComputation) {
          dropped.push({
            text: claim.text,
            reason: `UNGROUNDED_NUMBER:${missingNum}`,
          });
          continue;
        }
      }
    }

    const domains = new Set(
      citedRecords
        .map((r) => extractDomain(r.url))
        .filter((d): d is string => d !== null),
    );

    if (claim.state === "OFFICIAL") {
      const hasOfficial = [...domains].some((d) => isOfficialDomain(d));
      if (!hasOfficial) {
        dropped.push({
          text: claim.text,
          reason: "OFFICIAL_REQUIRES_OFFICIAL_DOMAIN",
        });
        continue;
      }
    }

    if (claim.state === "CORROBORATED" && domains.size < 2) {
      dropped.push({
        text: claim.text,
        reason: "CORROBORATED_REQUIRES_TWO_DOMAINS",
      });
      continue;
    }

    const citesConflictingPair =
      citedRecords.filter((r) => conflictingRecordIds.has(r.recordId)).length >= 2 ||
      conflicts.some(
        (cf) =>
          citedRecords.some((r) => cf.recordIds.includes(r.recordId)) &&
          claim.text.toLowerCase().includes(cf.entityName.toLowerCase()),
      );

    const isOnlyAiOverview =
      citedRecords.length > 0 &&
      citedRecords.every(
        (r) =>
          r.data !== null &&
          typeof r.data === "object" &&
          (r.data as Record<string, unknown>).sourceType === "google_ai_overview",
      );

    accepted.push({
      sectionKey: isOnlyAiOverview ? "unknowns" : claim.sectionKey,
      text: claim.text,
      state: isOnlyAiOverview
        ? "UNVERIFIED"
        : citesConflictingPair
          ? "CONFLICTING"
          : claim.state,
      confidence: claim.confidence,
      evidences: citedRecords.map((r) => ({
        recordId: r.recordId,
        sourceId: r.sourceId,
      })),
    });
  }

  return { accepted, dropped };
}
