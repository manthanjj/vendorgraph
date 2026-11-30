import { parse } from "tldts";

export function extractRegistrableDomain(hostnameOrUrl: string): string | null {
  let host = hostnameOrUrl.trim().toLowerCase();
  if (!host) return null;
  if (host.includes("://")) {
    try {
      host = new URL(host).hostname.toLowerCase();
    } catch {
      return null;
    }
  }
  const parsed = parse(host, { allowPrivateDomains: false });
  return parsed.domain ? parsed.domain.toLowerCase() : null;
}

export function isFirstPartyDomain(
  registrableDomain: string,
  companyDomain: string,
  aliases: string[] = [],
): boolean {
  const target = registrableDomain.toLowerCase();
  const base = companyDomain.toLowerCase();
  if (target === base) return true;
  return aliases.some((a) => a.toLowerCase() === target);
}
