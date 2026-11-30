import * as cheerio from "cheerio";
import { extractRegistrableDomain } from "./domains.js";

export type VendorGraphPageType =
  | "HOMEPAGE"
  | "LOGIN"
  | "SIGNUP"
  | "PRICING"
  | "SUPPORT"
  | "PRIVACY"
  | "OTHER";

export interface PickedPage {
  pageType: VendorGraphPageType;
  url: string;
}

const PAGE_PATTERNS: Array<{
  pageType: VendorGraphPageType;
  keywords: RegExp;
}> = [
  { pageType: "LOGIN", keywords: /\b(login|signin|sign-in|log-in)\b/i },
  {
    pageType: "SIGNUP",
    keywords: /\b(signup|sign-up|register|open-account|get-started)\b/i,
  },
  { pageType: "PRICING", keywords: /\b(pricing|fees|charges|plans)\b/i },
  { pageType: "SUPPORT", keywords: /\b(support|help|contact)\b/i },
  { pageType: "PRIVACY", keywords: /\b(privacy|subprocessor|sub-processor)\b/i },
];

export function pickKeyPages(
  html: string,
  homepageUrl: string,
  companyDomain: string,
  maxPages = 4,
): PickedPage[] {
  const $ = cheerio.load(html);
  const picked = new Map<VendorGraphPageType, string>();
  const seenUrls = new Set<string>([homepageUrl.replace(/\/$/, "")]);

  $("a[href]").each((_, el) => {
    if (picked.size >= maxPages) return false;
    const href = $(el).attr("href");
    if (!href) return;
    let resolved: URL;
    try {
      resolved = new URL(href, homepageUrl);
    } catch {
      return;
    }
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return;
    const reg = extractRegistrableDomain(resolved.hostname);
    if (reg !== companyDomain.toLowerCase()) return;

    resolved.hash = "";
    const normalizedUrl = resolved.toString().replace(/\/$/, "");
    if (seenUrls.has(normalizedUrl)) return;

    const anchorText = $(el).text().trim();
    const matchTarget = `${resolved.pathname} ${anchorText}`;

    for (const pattern of PAGE_PATTERNS) {
      if (picked.has(pattern.pageType)) continue;
      if (pattern.keywords.test(matchTarget)) {
        picked.set(pattern.pageType, resolved.toString());
        seenUrls.add(normalizedUrl);
        break;
      }
    }
    return undefined;
  });

  return [...picked.entries()].map(([pageType, url]) => ({
    pageType,
    url,
  }));
}
