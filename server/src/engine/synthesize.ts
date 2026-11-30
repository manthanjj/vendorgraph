import type { ApiCallSummary, CollectGap } from "./collect.js";
import type { NormalizedCollectedRecord } from "./normalize.js";
import type { ResolvedEntity } from "./resolve.js";
import type { DroppedClaim } from "./validate-claims.js";

export interface ReportChartSpec {
  type: "bar" | "line";
  title: string;
  xKey: string;
  series: string[];
  data: Array<Record<string, string | number>>;
}

export interface ComparisonTableRow {
  name: string;
  rating: string | number;
  reviews: string | number;
  area: string;
  price: string | number;
}

export interface PlannedTaskSummary {
  registryId: string;
  capability: string;
  purpose: string;
  estimatedCredits: number;
}

export interface SynthesizedReport {
  summary: string;
  keyFindings: Array<{
    id: string;
    sectionKey: string;
    text: string;
    state: string;
    confidence: number;
  }>;
  comparisonTable: ComparisonTableRow[];
  chart: ReportChartSpec | null;
  localLandscape: ResolvedEntity[];
  opportunities: string[];
  risks: string[];
  scenarios: Array<{
    id: string;
    text: string;
    state: string;
    confidence: number;
  }>;
  conflicts: Array<{
    id: string;
    text: string;
    state: string;
    confidence: number;
  }>;
  unknowns: string[];
  methodology: {
    playbooks: string[];
    tasksPlanned?: PlannedTaskSummary[];
    apisCalled: ApiCallSummary[];
    creditsUsed: number;
    claimsAccepted: number;
    claimsDropped: number;
    droppedReasons: DroppedClaim[];
    gaps: CollectGap[];
    stopReason: string;
    cacheHits?: number;
    savedByCacheCredits?: number;
    timings?: {
      understandMs: number;
      planMs: number;
      collectMs: number;
      reasonMs: number;
      totalMs: number;
    };
  };
  sources: Array<{
    recordId: string;
    url: string;
    title?: string;
  }>;
}

function toFiniteNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const cleaned = v.replace(/[₹$,\s]/g, "");
    const parsed = Number(cleaned);
    if (cleaned.length > 0 && Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function buildComparisonTable(
  records: NormalizedCollectedRecord[],
): ComparisonTableRow[] {
  const rows: ComparisonTableRow[] = [];
  const seen = new Set<string>();

  for (const r of records) {
    if (!r.data || typeof r.data !== "object" || Array.isArray(r.data)) continue;
    const d = r.data as Record<string, unknown>;
    const rawName = d.title ?? d.name ?? r.title;
    if (typeof rawName !== "string" || rawName.trim().length === 0) continue;

    const rating = toFiniteNumber(d.rating);
    const reviews = toFiniteNumber(d.reviews ?? d.reviewsCount);
    const price = toFiniteNumber(d.price ?? d.selling_price ?? d.mrp);

    if (rating === null && reviews === null && price === null) continue;

    const name = rawName.trim();
    const area =
      typeof d.address === "string" && d.address.trim()
        ? d.address.trim()
        : typeof d.area === "string" && d.area.trim()
          ? d.area.trim()
          : typeof d.platform === "string" && d.platform.trim()
            ? d.platform.trim()
            : "—";

    const key = `${name.toLowerCase()}::${area.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    rows.push({
      name,
      rating: rating ?? "—",
      reviews: reviews ?? "—",
      area,
      price: price ?? "—",
    });

    if (rows.length >= 15) break;
  }

  return rows;
}

export function buildChartFromRecords(
  records: NormalizedCollectedRecord[],
): ReportChartSpec | null {
  // 1. Local places: bar chart of rating & review count
  const placeData: Array<Record<string, string | number>> = [];
  const seenPlaces = new Set<string>();
  for (const r of records) {
    if (!r.data || typeof r.data !== "object" || Array.isArray(r.data)) continue;
    const d = r.data as Record<string, unknown>;
    const name = typeof (d.title ?? d.name ?? r.title) === "string"
      ? String(d.title ?? d.name ?? r.title).trim()
      : "";
    const rating = toFiniteNumber(d.rating);
    const reviews = toFiniteNumber(d.reviews ?? d.reviewsCount);
    if (name && (rating !== null || reviews !== null) && !seenPlaces.has(name.toLowerCase())) {
      seenPlaces.add(name.toLowerCase());
      placeData.push({
        name: name.slice(0, 28),
        rating: rating ?? 0,
        reviews: reviews ?? 0,
      });
    }
    if (placeData.length >= 10) break;
  }
  if (placeData.length > 0) {
    return {
      type: "bar",
      title: "Ratings & Review Counts by Place",
      xKey: "name",
      series: ["rating", "reviews"],
      data: placeData,
    };
  }

  // 2. Price comparison by platform / item
  const priceData: Array<Record<string, string | number>> = [];
  for (const r of records) {
    if (!r.data || typeof r.data !== "object" || Array.isArray(r.data)) continue;
    const d = r.data as Record<string, unknown>;
    const price = toFiniteNumber(d.price ?? d.selling_price ?? d.mrp);
    if (price !== null) {
      const label = String(d.platform ?? d.source ?? d.title ?? r.title ?? "Item").trim();
      priceData.push({
        item: label.slice(0, 28),
        price,
      });
    }
    if (priceData.length >= 10) break;
  }
  if (priceData.length > 0) {
    return {
      type: "bar",
      title: "Price by Source",
      xKey: "item",
      series: ["price"],
      data: priceData,
    };
  }

  // 3. Trends: line of interest over time
  const trendData: Array<Record<string, string | number>> = [];
  for (const r of records) {
    if (!r.data || typeof r.data !== "object" || Array.isArray(r.data)) continue;
    const d = r.data as Record<string, unknown>;
    const timeline = Array.isArray(d.interest_over_time)
      ? d.interest_over_time
      : Array.isArray(d.timeline)
        ? d.timeline
        : null;
    if (timeline) {
      for (const pt of timeline.slice(0, 24)) {
        if (pt && typeof pt === "object") {
          const pObj = pt as Record<string, unknown>;
          const date = typeof pObj.date === "string" ? pObj.date : "";
          const val = toFiniteNumber(
            pObj.value ??
              (Array.isArray(pObj.values)
                ? (pObj.values[0] as Record<string, unknown> | undefined)?.extracted_value
                : undefined),
          );
          if (date && val !== null) {
            trendData.push({ date, value: val });
          }
        }
      }
    }
    if (trendData.length > 0) break;
  }
  if (trendData.length > 0) {
    return {
      type: "line",
      title: "Search Interest Over Time",
      xKey: "date",
      series: ["value"],
      data: trendData,
    };
  }

  return null;
}

export function synthesizeReport(params: {
  summary: string;
  acceptedClaims: Array<{
    id: string;
    sectionKey: string;
    text: string;
    state: string;
    confidence: number;
  }>;
  droppedClaims: DroppedClaim[];
  opportunities: string[];
  risks: string[];
  unknowns: string[];
  entities: ResolvedEntity[];
  playbooks: string[];
  tasksPlanned?: PlannedTaskSummary[];
  apisCalled: ApiCallSummary[];
  gaps: CollectGap[];
  creditsUsed: number;
  stopReason: string;
  timings?: {
    understandMs: number;
    planMs: number;
    collectMs: number;
    reasonMs: number;
    totalMs: number;
  };
  records: NormalizedCollectedRecord[];
}): SynthesizedReport {
  const scenarios = params.acceptedClaims
    .filter(
      (c) =>
        c.state === "FORECAST" ||
        c.sectionKey.toLowerCase().includes("scenario"),
    )
    .map((c) => ({
      id: c.id,
      text: c.text,
      state: c.state,
      confidence: c.confidence,
    }));

  const conflicts = params.acceptedClaims
    .filter((c) => c.state === "CONFLICTING")
    .map((c) => ({
      id: c.id,
      text: c.text,
      state: c.state,
      confidence: c.confidence,
    }));

  const unverifiedAiClaims = params.acceptedClaims
    .filter((c) => c.sectionKey === "unknowns" || c.state === "UNVERIFIED")
    .map((c) => `${c.text} [UNVERIFIED]`);

  const keyFindings = params.acceptedClaims.filter(
    (c) =>
      c.sectionKey !== "unknowns" &&
      c.state !== "UNVERIFIED" &&
      c.state !== "FORECAST",
  );

  return {
    summary: params.summary,
    keyFindings,
    comparisonTable: buildComparisonTable(params.records),
    chart: buildChartFromRecords(params.records),
    localLandscape: params.entities.slice(0, 20),
    opportunities: params.opportunities,
    risks: params.risks,
    scenarios,
    conflicts,
    unknowns: [...params.unknowns, ...unverifiedAiClaims],
    methodology: {
      playbooks: params.playbooks,
      ...(params.tasksPlanned ? { tasksPlanned: params.tasksPlanned } : {}),
      apisCalled: params.apisCalled,
      creditsUsed: params.creditsUsed,
      claimsAccepted: params.acceptedClaims.length,
      claimsDropped: params.droppedClaims.length,
      droppedReasons: params.droppedClaims,
      gaps: params.gaps,
      stopReason: params.stopReason,
      cacheHits: params.apisCalled.filter((a) => a.cacheHit).length,
      savedByCacheCredits: params.apisCalled.reduce(
        (sum, a) => sum + (a.savedCredits ?? 0),
        0,
      ),
      ...(params.timings ? { timings: params.timings } : {}),
    },
    sources: params.records.map((r) => ({
      recordId: r.recordId,
      url: r.url,
      title: r.title,
    })),
  };
}
