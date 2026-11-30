import axios, { AxiosError, type AxiosInstance } from "axios";
import { z } from "zod";
import type { Adapter, AdapterContext, AdapterResult } from "../adapter.js";
import type { LastErrorInfo } from "../scrapingdog/client.js";

const WAYBACK_CDX_URL = "https://web.archive.org/cdx/search/cdx";
const RETRY_DELAYS_MS = [500, 1000, 2000] as const;

export const WaybackCdxParamsSchema = z.object({
  url: z.string().min(1),
  from: z
    .string()
    .regex(/^\d{8}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{8}$/)
    .optional(),
  limit: z.number().int().positive().max(100).default(20),
});

export type WaybackCdxParams = z.input<typeof WaybackCdxParamsSchema>;

export const WaybackCaptureSchema = z.object({
  timestamp: z.string().regex(/^\d{14}$/),
  original: z.string().url(),
  statuscode: z.string(),
  digest: z.string(),
  capturedAt: z.date(),
  archiveRawUrl: z.string().url(),
});

export type WaybackCapture = z.infer<typeof WaybackCaptureSchema>;

export const WaybackCdxResponseSchema = z.object({
  captures: z.array(WaybackCaptureSchema),
});

export type WaybackCdxData = z.infer<typeof WaybackCdxResponseSchema>;

export function buildWaybackRawUrl(timestamp: string, original: string): string {
  return `https://web.archive.org/web/${timestamp}id_/${original}`;
}

export function parseWaybackTimestamp(ts: string): Date {
  const year = Number(ts.slice(0, 4));
  const month = Number(ts.slice(4, 6)) - 1;
  const day = Number(ts.slice(6, 8));
  const hour = Number(ts.slice(8, 10));
  const minute = Number(ts.slice(10, 12));
  const second = Number(ts.slice(12, 14));
  return new Date(Date.UTC(year, month, day, hour, minute, second));
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class WaybackCdxAdapter
  implements Adapter<WaybackCdxParams, WaybackCdxData>
{
  readonly name = "waybackCdx";
  private lastError: LastErrorInfo | null = null;

  constructor(
    private readonly http: AxiosInstance = axios.create(),
    private readonly sleep: (ms: number) => Promise<void> = defaultSleep,
  ) {}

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
    rawParams: WaybackCdxParams,
    _ctx?: AdapterContext,
  ): Promise<AdapterResult<WaybackCdxData>> {
    const parsed = WaybackCdxParamsSchema.parse(rawParams);
    const startMs = Date.now();

    let rows: unknown;
    let httpStatus: number | undefined;
    let lastErr: unknown;

    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      try {
        const res = await this.http.get<unknown>(WAYBACK_CDX_URL, {
          params: {
            url: parsed.url,
            output: "json",
            fl: "timestamp,original,statuscode,digest",
            filter: "statuscode:200",
            from: parsed.from,
            to: parsed.to,
            limit: parsed.limit,
          },
          timeout: 30_000,
        });
        rows = res.data;
        httpStatus = res.status;
        lastErr = undefined;
        break;
      } catch (err) {
        lastErr = err;
        const status = err instanceof AxiosError ? err.response?.status : undefined;
        const retryable = status === undefined || status === 429 || (status >= 500 && status <= 599);
        const delay = RETRY_DELAYS_MS[attempt];
        if (!retryable || delay === undefined) {
          break;
        }
        await this.sleep(delay);
      }
    }

    const durationMs = Math.max(0, Date.now() - startMs);

    if (lastErr !== undefined) {
      const status = lastErr instanceof AxiosError ? lastErr.response?.status : undefined;
      const message =
        lastErr instanceof Error ? lastErr.message : String(lastErr);
      this.lastError = {
        code: "UPSTREAM_ERROR",
        message,
        at: new Date().toISOString(),
      };
      return {
        ok: false,
        error: {
          code: "UPSTREAM_ERROR",
          message: `Wayback CDX error: ${message}`,
          retryable: status === undefined || status === 429 || status >= 500,
          httpStatus: status,
        },
        meta: { api: this.name, credits: 0, durationMs, cacheHit: false, httpStatus: status },
      };
    }

    if (!Array.isArray(rows)) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESPONSE",
          message: "Wayback CDX did not return a JSON array",
          retryable: false,
          httpStatus,
        },
        meta: { api: this.name, credits: 0, durationMs, cacheHit: false, httpStatus },
      };
    }

    const captures: WaybackCapture[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!Array.isArray(row) || row.length < 4) continue;
      if (i === 0 && row[0] === "timestamp") continue;
      const timestamp = String(row[0]);
      const original = String(row[1]);
      const statuscode = String(row[2]);
      const digest = String(row[3]);
      const candidate = WaybackCaptureSchema.safeParse({
        timestamp,
        original,
        statuscode,
        digest,
        capturedAt: parseWaybackTimestamp(timestamp),
        archiveRawUrl: buildWaybackRawUrl(timestamp, original),
      });
      if (candidate.success) {
        captures.push(candidate.data);
      }
    }

    return {
      ok: true,
      data: { captures },
      meta: {
        api: this.name,
        credits: 0,
        durationMs,
        cacheHit: false,
        httpStatus,
      },
    };
  }
}
