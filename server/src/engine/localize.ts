import type { NormalizedCollectedRecord } from "./normalize.js";

const INDIA_GOOGLE_SPECS = new Set([
  "sd.google_search",
  "sd.google_search_light",
  "sd.google_maps_search",
  "sd.google_news_v2",
  "sd.google_jobs",
]);

const KNOWN_INDIAN_CITIES_TO_STATE: Record<string, string> = {
  dausa: "Rajasthan",
  jaipur: "Rajasthan",
  jodhpur: "Rajasthan",
  udaipur: "Rajasthan",
  kota: "Rajasthan",
  ajmer: "Rajasthan",
  bikaner: "Rajasthan",
  alwar: "Rajasthan",
  pune: "Maharashtra",
  mumbai: "Maharashtra",
  bengaluru: "Karnataka",
  bangalore: "Karnataka",
  hyderabad: "Telangana",
  chennai: "Tamil Nadu",
  kolkata: "West Bengal",
  ahmedabad: "Gujarat",
  surat: "Gujarat",
  indore: "Madhya Pradesh",
  bhopal: "Madhya Pradesh",
  lucknow: "Uttar Pradesh",
  kanpur: "Uttar Pradesh",
  noida: "Uttar Pradesh",
  gurugram: "Haryana",
  gurgaon: "Haryana",
  chandigarh: "Punjab",
  patna: "Bihar",
  kochi: "Kerala",
};

const OUT_OF_COUNTRY_PATTERNS = [
  /\b(?:united states|usa|u\.s\.a\.|canada|united kingdom|australia)\b/i,
  /,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\s+\d{5}\b/,
  /\b(?:new york|los angeles|san francisco|chicago|houston|austin|seattle|london|toronto|sydney)\b/i,
];

const OUT_OF_COUNTRY_TLDS = [".uk", ".au", ".ca", ".de", ".fr", ".us"];

export function enrichPlaceQuery(query: string, location?: string | null): string {
  let q = query.trim();
  const loc = location?.trim();
  if (loc) {
    const locTokens = loc
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((t) => t.length >= 3);
    const qLower = q.toLowerCase();
    for (const token of locTokens) {
      if (!qLower.includes(token)) {
        q = `${q} ${token}`;
      }
    }
  }

  const qLower = q.toLowerCase();
  for (const [city, state] of Object.entries(KNOWN_INDIAN_CITIES_TO_STATE)) {
    if (qLower.includes(city) && !qLower.includes(state.toLowerCase())) {
      q = `${q} ${state}`;
      break;
    }
  }
  return q;
}

export function localizeTaskInput(
  registryId: string,
  rawInput: Record<string, unknown>,
  location?: string | null,
): Record<string, unknown> {
  const next = { ...rawInput };

  if (INDIA_GOOGLE_SPECS.has(registryId)) {
    if (!next.country) next.country = "in";
    if (!next.domain && registryId !== "sd.google_news_v2") {
      next.domain = "google.co.in";
    }
  } else if (registryId === "sd.bing_search") {
    if (!next.cc && !next.mkt) next.cc = "in";
  } else if (registryId === "sd.google_trends" || registryId === "sd.google_trends_trending") {
    if (!next.geo) next.geo = "IN";
  } else if (registryId === "sd.youtube_search") {
    if (!next.country) next.country = "in";
  }

  if (typeof next.query === "string" && next.query.trim().length > 0) {
    next.query = enrichPlaceQuery(next.query, location);
  } else if (typeof next.search_query === "string" && next.search_query.trim().length > 0) {
    next.search_query = enrichPlaceQuery(next.search_query, location);
  }

  return next;
}

export function isOutOfPlaceRecord(
  record: NormalizedCollectedRecord,
  question: string,
  location?: string | null,
): boolean {
  const context = `${question} ${location ?? ""}`.toLowerCase();
  const isIndiaContext =
    context.includes("india") ||
    Object.keys(KNOWN_INDIAN_CITIES_TO_STATE).some((c) => context.includes(c));

  if (!isIndiaContext) return false;

  // Check URL TLD
  try {
    const hostname = new URL(record.url).hostname.toLowerCase();
    if (OUT_OF_COUNTRY_TLDS.some((tld) => hostname.endsWith(tld))) {
      return true;
    }
  } catch {
    // ignore invalid URL
  }

  const textParts: string[] = [record.title ?? ""];
  if (record.data && typeof record.data === "object") {
    const d = record.data as Record<string, unknown>;
    if (typeof d.address === "string") textParts.push(d.address);
    if (typeof d.location === "string") textParts.push(d.location);
    if (typeof d.snippet === "string") textParts.push(d.snippet);
  }
  const combined = textParts.join(" ");

  return OUT_OF_COUNTRY_PATTERNS.some((re) => re.test(combined));
}
