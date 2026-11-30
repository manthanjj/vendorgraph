import * as cheerio from "cheerio";
import { extractRegistrableDomain, isFirstPartyDomain } from "./domains.js";

export interface ExtractedObservation {
  registrableDomain: string;
  rawUrl: string;
  tag: string;
  attribute: string;
  context: string;
  isFirstParty: boolean;
}

const RELEVANT_LINK_RELS = new Set([
  "stylesheet",
  "preconnect",
  "dns-prefetch",
]);

const INLINE_URL_REGEX = /https?:\/\/([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})(?:\/[^\s"'`<>)]*)?/g;
const GTM_ID_REGEX = /\b(GTM-[A-Z0-9]{4,})\b/g;

function resolveUrl(raw: string, baseUrl: string): string | null {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("javascript:") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("tel:") ||
    trimmed.startsWith("#")
  ) {
    return null;
  }
  try {
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return null;
  }
}

function truncateContext(text: string, maxLen = 300): string {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > maxLen ? compact.slice(0, maxLen) : compact;
}

export function extractObservationsFromHtml(params: {
  html: string;
  pageUrl: string;
  companyDomain: string;
  catalogueDomains?: Set<string>;
  aliases?: string[];
}): ExtractedObservation[] {
  const $ = cheerio.load(params.html);
  const results: ExtractedObservation[] = [];
  const seen = new Set<string>();

  const pushObservation = (
    rawUrl: string,
    tag: string,
    attribute: string,
    context: string,
  ) => {
    const registrable = extractRegistrableDomain(rawUrl);
    if (!registrable) return;
    const key = `${registrable}|${tag}|${attribute}|${rawUrl}`;
    if (seen.has(key)) return;
    seen.add(key);

    results.push({
      registrableDomain: registrable,
      rawUrl,
      tag,
      attribute,
      context: truncateContext(context, 300),
      isFirstParty: isFirstPartyDomain(
        registrable,
        params.companyDomain,
        params.aliases,
      ),
    });
  };

  $("script[src]").each((_, el) => {
    const src = $(el).attr("src");
    if (!src) return;
    const resolved = resolveUrl(src, params.pageUrl);
    if (resolved) {
      pushObservation(resolved, "script", "src", $.html(el));
    }
  });

  $("link[href]").each((_, el) => {
    const rel = ($(el).attr("rel") ?? "").toLowerCase();
    const relTokens = rel.split(/\s+/).filter(Boolean);
    if (!relTokens.some((t) => RELEVANT_LINK_RELS.has(t))) return;
    const href = $(el).attr("href");
    if (!href) return;
    const resolved = resolveUrl(href, params.pageUrl);
    if (resolved) {
      pushObservation(resolved, "link", "href", $.html(el));
    }
  });

  $("iframe[src]").each((_, el) => {
    const src = $(el).attr("src");
    if (!src) return;
    const resolved = resolveUrl(src, params.pageUrl);
    if (resolved) {
      pushObservation(resolved, "iframe", "src", $.html(el));
    }
  });

  $("img[src]").each((_, el) => {
    const src = $(el).attr("src");
    if (!src) return;
    const resolved = resolveUrl(src, params.pageUrl);
    if (resolved) {
      pushObservation(resolved, "img", "src", $.html(el));
    }
  });

  $("form[action]").each((_, el) => {
    const action = $(el).attr("action");
    if (!action) return;
    const resolved = resolveUrl(action, params.pageUrl);
    if (resolved) {
      pushObservation(resolved, "form", "action", $.html(el));
    }
  });

  if (params.catalogueDomains && params.catalogueDomains.size > 0) {
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href");
      if (!href) return;
      const resolved = resolveUrl(href, params.pageUrl);
      if (!resolved) return;
      const reg = extractRegistrableDomain(resolved);
      if (reg && params.catalogueDomains!.has(reg)) {
        pushObservation(
          resolved,
          "a",
          "href",
          `${$(el).text().trim()} ${resolved}`,
        );
      }
    });
  }

  // Inline script hostnames and GTM container IDs
  $("script:not([src])").each((_, el) => {
    const text = $(el).text();
    if (!text) return;

    for (const match of text.matchAll(INLINE_URL_REGEX)) {
      const fullUrl = match[0];
      const idx = match.index ?? 0;
      const snippet = text.slice(Math.max(0, idx - 80), idx + 180);
      pushObservation(fullUrl, "inline-script", "text", snippet);
    }

    for (const match of text.matchAll(GTM_ID_REGEX)) {
      const gtmId = match[1];
      if (!gtmId) continue;
      const idx = match.index ?? 0;
      const snippet = text.slice(Math.max(0, idx - 80), idx + 160);
      pushObservation(
        `https://www.googletagmanager.com/gtm.js?id=${gtmId}`,
        "inline-script",
        "text",
        snippet,
      );
    }
  });

  return results;
}
