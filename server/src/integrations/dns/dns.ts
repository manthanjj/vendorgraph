import dns from "node:dns/promises";
import { z } from "zod";
import type { Adapter, AdapterContext, AdapterResult } from "../adapter.js";
import type { LastErrorInfo } from "../scrapingdog/client.js";

export const DnsParamsSchema = z.object({
  domain: z.string().min(1),
});

export type DnsParams = z.input<typeof DnsParamsSchema>;

export const DnsRecordSchema = z.object({
  host: z.string(),
  type: z.enum(["TXT", "MX", "CNAME"]),
  value: z.string(),
  priority: z.number().int().optional(),
});

export type DnsRecord = z.infer<typeof DnsRecordSchema>;

export const DnsResponseSchema = z.object({
  domain: z.string(),
  records: z.array(DnsRecordSchema),
});

export type DnsData = z.infer<typeof DnsResponseSchema>;

export interface DnsResolverLike {
  resolveTxt(hostname: string): Promise<string[][]>;
  resolveMx(hostname: string): Promise<Array<{ exchange: string; priority: number }>>;
  resolveCname(hostname: string): Promise<string[]>;
}

const IGNORED_DNS_CODES = new Set(["ENODATA", "ENOTFOUND", "ESERVFAIL", "ENOREFUSED"]);

async function safeResolve<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (IGNORED_DNS_CODES.has(code)) {
      return fallback;
    }
    throw err;
  }
}

export class DnsAdapter implements Adapter<DnsParams, DnsData> {
  readonly name = "dns";
  private lastError: LastErrorInfo | null = null;

  constructor(private readonly resolver: DnsResolverLike = dns) {}

  isEnabled(): boolean {
    return true;
  }

  isConfigured(): boolean {
    return true;
  }

  creditsFor(): number {
    return 0;
  }

  getLastError(): LastErrorInfo | null {
    return this.lastError;
  }

  async execute(
    rawParams: DnsParams,
    _ctx?: AdapterContext,
  ): Promise<AdapterResult<DnsData>> {
    const parsed = DnsParamsSchema.parse(rawParams);
    const startMs = Date.now();
    const apex = parsed.domain.toLowerCase().replace(/^www\./, "");
    const hosts = [apex, `www.${apex}`];

    try {
      const records: DnsRecord[] = [];
      for (const host of hosts) {
        const [txtRows, mxRows, cnameRows] = await Promise.all([
          safeResolve(() => this.resolver.resolveTxt(host), []),
          safeResolve(() => this.resolver.resolveMx(host), []),
          safeResolve(() => this.resolver.resolveCname(host), []),
        ]);

        for (const chunks of txtRows) {
          records.push({
            host,
            type: "TXT",
            value: chunks.join(""),
          });
        }
        for (const mx of mxRows) {
          records.push({
            host,
            type: "MX",
            value: mx.exchange,
            priority: mx.priority,
          });
        }
        for (const cname of cnameRows) {
          records.push({
            host,
            type: "CNAME",
            value: cname,
          });
        }
      }

      return {
        ok: true,
        data: { domain: apex, records },
        meta: {
          api: this.name,
          credits: 0,
          durationMs: Math.max(0, Date.now() - startMs),
          cacheHit: false,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = {
        code: "UPSTREAM_ERROR",
        message,
        at: new Date().toISOString(),
      };
      return {
        ok: false,
        error: {
          code: "UPSTREAM_ERROR",
          message: `DNS lookup failed: ${message}`,
          retryable: true,
        },
        meta: {
          api: this.name,
          credits: 0,
          durationMs: Math.max(0, Date.now() - startMs),
          cacheHit: false,
        },
      };
    }
  }
}
