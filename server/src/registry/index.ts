import { openalexWorksSpec } from "./apis/academic/openalex-works.js";
import { semanticScholarPapersSpec } from "./apis/academic/semantic-scholar-papers.js";
import { sdAmazonSearchSpec } from "./apis/commerce/sd-amazon-search.js";
import { sdFlipkartSearchSpec } from "./apis/commerce/sd-flipkart-search.js";
import { eodhdEodSpec } from "./apis/finance/eodhd-eod.js";
import { frankfurterRatesSpec } from "./apis/finance/frankfurter-rates.js";
import { sdGoogleFinanceSpec } from "./apis/finance/sd-google-finance.js";
import { sdGoogleJobsSpec } from "./apis/jobs/sd-google-jobs.js";
import { nominatimGeocodeSpec } from "./apis/local/nominatim-geocode.js";
import { sdGoogleMapsPlacesSpec } from "./apis/local/sd-google-maps-places.js";
import { sdGoogleMapsReviewsSpec } from "./apis/local/sd-google-maps-reviews.js";
import { sdGoogleMapsSearchSpec } from "./apis/local/sd-google-maps-search.js";
import { sdGoogleNewsV2Spec } from "./apis/news/sd-google-news-v2.js";
import { dnsLookupSpec } from "./apis/other/dns-lookup.js";
import { sdAccountSpec } from "./apis/other/sd-account.js";
import { sdBlinkitSearchSpec } from "./apis/quick_commerce/sd-blinkit-search.js";
import { sdSwiggyInstamartSearchSpec } from "./apis/quick_commerce/sd-swiggy-instamart-search.js";
import { sdGoogleSearchLightSpec } from "./apis/search/sd-google-search-light.js";
import { sdGoogleSearchSpec } from "./apis/search/sd-google-search.js";
import { sdLinkedInCompanySpec } from "./apis/social/sd-linkedin-company.js";
import { sdGoogleTrendsSpec } from "./apis/trends/sd-google-trends.js";
import { sdScreenshotSpec } from "./apis/web/sd-screenshot.js";
import { sdWebScrapeSpec } from "./apis/web/sd-web-scrape.js";
import { waybackCdxSpec } from "./apis/web/wayback-cdx.js";
import type { ApiCategory, ApiSpec } from "./types.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const ALL_SPECS: readonly ApiSpec<any, any>[] = [
  sdWebScrapeSpec,
  sdScreenshotSpec,
  sdAccountSpec,
  sdGoogleSearchSpec,
  sdGoogleSearchLightSpec,
  sdGoogleNewsV2Spec,
  sdGoogleJobsSpec,
  sdLinkedInCompanySpec,
  waybackCdxSpec,
  dnsLookupSpec,
  sdGoogleMapsSearchSpec,
  sdGoogleMapsPlacesSpec,
  sdGoogleMapsReviewsSpec,
  sdGoogleTrendsSpec,
  sdBlinkitSearchSpec,
  sdSwiggyInstamartSearchSpec,
  sdAmazonSearchSpec,
  sdFlipkartSearchSpec,
  sdGoogleFinanceSpec,
  eodhdEodSpec,
  frankfurterRatesSpec,
  openalexWorksSpec,
  semanticScholarPapersSpec,
  nominatimGeocodeSpec,
];

const SPEC_MAP = new Map<string, ApiSpec<unknown, unknown>>(
  ALL_SPECS.map((s) => [s.id, s as ApiSpec<unknown, unknown>]),
);

export function getSpec(id: string): ApiSpec<unknown, unknown> | undefined {
  return SPEC_MAP.get(id);
}

export function listSpecs(): ApiSpec<unknown, unknown>[] {
  return [...SPEC_MAP.values()];
}

export function getSpecsByCategory(
  category: ApiCategory,
): ApiSpec<unknown, unknown>[] {
  return listSpecs().filter((s) => s.category === category);
}

export interface PlannerApiSummary {
  id: string;
  name: string;
  provider: string;
  category: ApiCategory;
  capabilities: string[];
  description: string;
  estimatedCredits: number;
  inScope: boolean;
}

export function listForPlanner(): PlannerApiSummary[] {
  return listSpecs()
    .filter((s) => s.inScope)
    .map((s) => ({
      id: s.id,
      name: s.name,
      provider: s.provider,
      category: s.category,
      capabilities: s.capabilities,
      description: s.description,
      estimatedCredits: s.creditCost(s.sampleInput),
      inScope: s.inScope,
    }));
}
