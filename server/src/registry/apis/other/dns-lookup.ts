import type { z } from "zod";
import {
  DnsParamsSchema,
  DnsResponseSchema,
} from "../../../integrations/dns/dns.js";
import type { ApiSpec } from "../../types.js";

export const dnsLookupSpec: ApiSpec<
  z.input<typeof DnsParamsSchema>,
  z.infer<typeof DnsResponseSchema>
> = {
  id: "dns.lookup",
  name: "DNS Resolver (TXT/MX/CNAME)",
  provider: "dns",
  category: "other",
  capabilities: ["dns_records"],
  description: "Resolve TXT, MX, and CNAME records for apex and www subdomains",
  docsUrl: "https://nodejs.org/api/dns.html",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "dns://resolve",
  auth: "none",
  input: DnsParamsSchema,
  sampleInput: { domain: "example.com" },
  creditCost: () => 0,
  output: DnsResponseSchema,
  normalize: (data) =>
    data.records.map((rec) => ({
      kind: "page" as const,
      entityName: data.domain,
      data: rec,
    })),
  timeoutMs: 10_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
