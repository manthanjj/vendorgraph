import dns from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { parse } from "tldts";

export type TargetValidationResult =
  | {
      ok: true;
      registrableDomain: string;
      hostname: string;
      homepageUrl: string;
    }
  | {
      ok: false;
      code:
        | "INVALID_TARGET"
        | "UNSAFE_TARGET"
        | "NEEDS_CONFIRMATION"
        | "DNS_BLOCKED";
      message: string;
    };

export type DnsLookupFn = (
  hostname: string,
) => Promise<Array<{ address: string; family: number }>>;

const BLOCKED_SUFFIXES = [".local", ".internal", ".localhost", ".arpa"];

export function isBlockedIpAddress(rawIp: string): boolean {
  try {
    const parsed = ipaddr.parse(rawIp);
    const range = parsed.range();
    // Only allow globally routable unicast addresses
    return range !== "unicast";
  } catch {
    return true;
  }
}

export async function validateTarget(
  rawInput: string,
  lookup: DnsLookupFn = (host) => dns.lookup(host, { all: true }),
): Promise<TargetValidationResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      code: "INVALID_TARGET",
      message: "Target domain or URL is required",
    };
  }

  // Reject explicit non-http(s) schemes
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return {
      ok: false,
      code: "UNSAFE_TARGET",
      message: "Only http:// and https:// URLs are allowed",
    };
  }

  const candidateUrl = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(candidateUrl);
  } catch {
    return {
      ok: false,
      code: "INVALID_TARGET",
      message: `Invalid URL or domain: ${trimmed}`,
    };
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    return {
      ok: false,
      code: "UNSAFE_TARGET",
      message: "Only http:// and https:// URLs are allowed",
    };
  }

  const hostname = parsedUrl.hostname.toLowerCase().replace(/\.$/, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    BLOCKED_SUFFIXES.some((s) => hostname.endsWith(s))
  ) {
    return {
      ok: false,
      code: "UNSAFE_TARGET",
      message: `Blocked internal/local hostname: ${hostname || trimmed}`,
    };
  }

  // Reject IPv4/IPv6 literals (including bracketed IPv6 in URL)
  const unbracketed = hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(unbracketed)) {
    return {
      ok: false,
      code: "UNSAFE_TARGET",
      message: `IP literal targets are not allowed: ${unbracketed}`,
    };
  }

  if (!hostname.includes(".")) {
    return {
      ok: false,
      code: "NEEDS_CONFIRMATION",
      message: `Target "${trimmed}" looks like a company name rather than a domain`,
    };
  }

  const tld = parse(hostname, { allowPrivateDomains: false });
  if (!tld.domain || !tld.isIcann) {
    return {
      ok: false,
      code: "INVALID_TARGET",
      message: `Could not extract a valid registrable domain from: ${hostname}`,
    };
  }

  try {
    const records = await lookup(hostname);
    if (records.length === 0) {
      return {
        ok: false,
        code: "DNS_BLOCKED",
        message: `No DNS A/AAAA records found for ${hostname}`,
      };
    }
    const hasPublicIp = records.some((r) => !isBlockedIpAddress(r.address));
    if (!hasPublicIp) {
      return {
        ok: false,
        code: "DNS_BLOCKED",
        message: `Target ${hostname} resolves only to private, loopback, or reserved IP ranges`,
      };
    }
  } catch {
    // Allow DNS lookup failure to be handled or surfaced; do not bypass if private
    return {
      ok: false,
      code: "DNS_BLOCKED",
      message: `DNS resolution failed for ${hostname}`,
    };
  }

  const registrableDomain = tld.domain.toLowerCase();
  return {
    ok: true,
    registrableDomain,
    hostname,
    homepageUrl: `https://${registrableDomain}/`,
  };
}
