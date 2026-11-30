export interface PlaybookDefinition {
  id: string;
  name: string;
  capabilities: string[];
  safetyRules?: string[];
  disclosures?: string[];
}

export const PLAYBOOKS: readonly PlaybookDefinition[] = [
  {
    id: "business_opportunity",
    name: "Business Opportunity",
    capabilities: [
      "web_search",
      "official_site",
      "local_listing",
      "reviews",
      "shelf_price",
      "online_price",
      "demand_trend",
      "news",
    ],
  },
  {
    id: "product_comparison",
    name: "Product Comparison",
    capabilities: [
      "marketplace_search",
      "product_detail",
      "product_reviews",
      "shopping_aggregator",
      "images",
    ],
  },
  {
    id: "company_profile",
    name: "Company & Vendor Profile",
    capabilities: [
      "company_profile",
      "web_search",
      "news",
      "jobs",
      "page_fetch",
      "dns_records",
      "archive_index",
    ],
  },
  {
    id: "academic",
    name: "Academic Research",
    capabilities: ["scholarly_search", "citations", "patents", "web_search"],
    disclosures: ["Cite Semantic Scholar / OpenAlex sources and DOIs."],
  },
  {
    id: "travel",
    name: "Travel Research",
    capabilities: ["flights", "hotels", "rentals", "travel_reviews"],
  },
  {
    id: "financial_snapshot",
    name: "Financial Snapshot",
    capabilities: ["quote", "price_history", "news", "interest_trend"],
    safetyRules: [
      "Research only: never present predictions as certain.",
      "No trading execution and no buy/sell recommendations.",
      "Any forward scenario must be labelled FORECAST in scenario sections.",
    ],
    disclosures: [
      "Market data may be delayed (EOD or 15+ minutes); check market-closed timestamps.",
      "NSE regular trading hours: 09:15–15:30 IST (Mon–Fri, excluding market holidays).",
    ],
  },
  {
    id: "local_landscape",
    name: "Local Landscape",
    capabilities: [
      "local_listing",
      "reviews",
      "web_search",
      "demand_trend",
      "news",
      "geocode",
      "photos",
      "posts",
    ],
    disclosures: ["Geocoding data © OpenStreetMap contributors via Nominatim."],
  },
  {
    id: "universal",
    name: "Universal Web Research",
    capabilities: ["web_search", "news", "page_fetch"],
  },
];

export function playbooksUsingCapabilities(capabilities: string[]): string[] {
  const capSet = new Set(capabilities);
  return PLAYBOOKS.filter((pb) =>
    pb.capabilities.some((c) => capSet.has(c)),
  ).map((pb) => pb.id);
}
