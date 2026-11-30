import crypto from "node:crypto";
import axios, { type AxiosInstance, type AxiosResponse, AxiosError } from "axios";
import pLimit from "p-limit";
import pino from "pino";
import type { AdapterContext, AdapterError, AdapterResult } from "../adapter.js";
import { loadEnv } from "../../config/env.js";
import { getPrisma } from "../../db/prisma.js";

const SCRAPINGDOG_BASE_URL = "https://api.scrapingdog.com";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const RETRY_DELAYS_MS = [500, 1000, 2000] as const;

export const PLAIN_TIMEOUT_MS = 30_000;
export const JS_OR_SCREENSHOT_TIMEOUT_MS = 60_000;

export interface ApiRequestLogInput {
  investigationId?: string;
  api: string;
  paramsHash: string;
  paramsRedacted: Record<string, unknown>;
  httpStatus?: number;
  ok: boolean;
  credits: number;
  durationMs: number;
  cacheHit: boolean;
  errorCode?: string;
}

export interface ApiRequestStore {
  record(entry: ApiRequestLogInput): Promise<string | undefined>;
}

export interface CacheEntry<T = unknown> {
  data: T;
  httpStatus: number;
  storedAt: number;
}

export interface ScrapingdogRequestOptions {
  api: string;
  endpoint: string;
  params: Record<string, string | number | boolean | undefined>;
  credits: number;
  timeoutMs: number;
  responseType?: "json" | "text" | "arraybuffer";
  ctx?: AdapterContext;
  skipCache?: boolean;
}

export interface LastErrorInfo {
  code: string;
  message: string;
  at: string;
}

function canonicalizeParams(
  params: Record<string, string | number | boolean | undefined>,
): Record<string, string | number | boolean> {
  const sorted: Record<string, string | number | boolean> = {};
  const keys = Object.keys(params)
    .filter((k) => k !== "api_key" && params[k] !== undefined)
    .sort();
  for (const key of keys) {
    const val = params[key];
    if (val !== undefined) {
      sorted[key] = val;
    }
  }
  return sorted;
}

export function computeParamsHash(
  api: string,
  params: Record<string, string | number | boolean | undefined>,
): { paramsHash: string; paramsRedacted: Record<string, unknown> } {
  const canonical = canonicalizeParams(params);
  const paramsHash = crypto
    .createHash("sha256")
    .update(`${api}:${JSON.stringify(canonical)}`)
    .digest("hex");
  const paramsRedacted: Record<string, unknown> = {
    ...canonical,
    api_key: "[REDACTED]",
  };
  return { paramsHash, paramsRedacted };
}

class PrismaApiRequestStore implements ApiRequestStore {
  private readonly logger = pino({ name: "scrapingdog-store" });

  async record(entry: ApiRequestLogInput): Promise<string | undefined> {
    try {
      const prisma = getPrisma();
      const row = await prisma.apiRequest.create({
        data: {
          investigationId: entry.investigationId ?? null,
          api: entry.api,
          paramsHash: entry.paramsHash,
          paramsRedacted: entry.paramsRedacted as object,
          httpStatus: entry.httpStatus ?? null,
          ok: entry.ok,
          credits: entry.credits,
          durationMs: entry.durationMs,
          cacheHit: entry.cacheHit,
          errorCode: entry.errorCode ?? null,
        },
        select: { id: true },
      });
      return row.id;
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err), api: entry.api },
        "Could not persist ApiRequest row to database",
      );
      return undefined;
    }
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number | undefined): boolean {
  if (status === undefined) return true; // network error
  if (status === 429) return true;
  return status >= 500 && status <= 599;
}

function classifyHttpFailure(err: unknown): AdapterError {
  if (err instanceof AxiosError || (typeof err === "object" && err !== null && "isAxiosError" in err)) {
    const axiosErr = err as AxiosError;
    if (axiosErr.code === "ECONNABORTED" || axiosErr.code === "ETIMEDOUT") {
      return {
        code: "TIMEOUT",
        message: `Request timed out (${axiosErr.message})`,
        retryable: true,
      };
    }
    const status = axiosErr.response?.status;
    if (status === 429) {
      return {
        code: "RATE_LIMITED",
        message: "Scrapingdog rate limit exceeded (HTTP 429)",
        retryable: true,
        httpStatus: 429,
      };
    }
    if (status !== undefined) {
      const retryable = isRetryableStatus(status);
      return {
        code: "UPSTREAM_ERROR",
        message: `Scrapingdog HTTP ${status}: ${axiosErr.message}`,
        retryable,
        httpStatus: status,
      };
    }
    return {
      code: "UPSTREAM_ERROR",
      message: `Network error: ${axiosErr.message}`,
      retryable: true,
    };
  }

  return {
    code: "UPSTREAM_ERROR",
    message: err instanceof Error ? err.message : String(err),
    retryable: false,
  };
}

export interface ScrapingdogClientDeps {
  apiKey?: string;
  concurrency?: number;
  http?: AxiosInstance;
  store?: ApiRequestStore;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export class ScrapingdogClient {
  private readonly apiKey: string | undefined;
  private readonly limit: ReturnType<typeof pLimit>;
  private readonly http: AxiosInstance;
  private readonly store: ApiRequestStore;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly lastErrors = new Map<string, LastErrorInfo>();

  constructor(deps: ScrapingdogClientDeps = {}) {
    const env = loadEnv();
    this.apiKey = deps.apiKey ?? env.SCRAPINGDOG_API_KEY;
    const concurrency = deps.concurrency ?? env.SCRAPINGDOG_CONCURRENCY;
    this.limit = pLimit(concurrency);
    this.http =
      deps.http ??
      axios.create({
        baseURL: SCRAPINGDOG_BASE_URL,
      });
    this.store = deps.store ?? new PrismaApiRequestStore();
    this.sleep = deps.sleep ?? defaultSleep;
    this.now = deps.now ?? Date.now;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  getLastError(api: string): LastErrorInfo | null {
    return this.lastErrors.get(api) ?? null;
  }

  async request<T>(
    opts: ScrapingdogRequestOptions,
  ): Promise<AdapterResult<{ payload: T; contentType?: string; httpStatus: number }>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: {
          code: "ADAPTER_DISABLED",
          message: "SCRAPINGDOG_API_KEY is not configured",
          retryable: false,
        },
      };
    }

    const { paramsHash, paramsRedacted } = computeParamsHash(opts.api, opts.params);
    const startMs = this.now();

    if (!opts.skipCache) {
      const cached = this.cache.get(paramsHash);
      if (cached && this.now() - cached.storedAt < CACHE_TTL_MS) {
        const durationMs = Math.max(0, this.now() - startMs);
        const apiRequestId = await this.store.record({
          investigationId: opts.ctx?.investigationId,
          api: opts.api,
          paramsHash,
          paramsRedacted,
          httpStatus: cached.httpStatus,
          ok: true,
          credits: 0,
          durationMs,
          cacheHit: true,
        });
        return {
          ok: true,
          data: {
            payload: cached.data as T,
            httpStatus: cached.httpStatus,
          },
          meta: {
            api: opts.api,
            credits: 0,
            durationMs,
            cacheHit: true,
            httpStatus: cached.httpStatus,
            apiRequestId,
          },
        };
      }
    }

    return this.limit(async () => {
      let lastFailure: AdapterError | undefined;
      let response: AxiosResponse<T> | undefined;

      for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
        try {
          response = await this.http.get<T>(opts.endpoint, {
            params: {
              ...canonicalizeParams(opts.params),
              api_key: this.apiKey,
            },
            timeout: opts.timeoutMs,
            responseType: opts.responseType ?? "json",
          });
          break;
        } catch (err) {
          lastFailure = classifyHttpFailure(err);
          const delay = RETRY_DELAYS_MS[attempt];
          if (!lastFailure.retryable || delay === undefined) {
            break;
          }
          await this.sleep(delay);
        }
      }

      const durationMs = Math.max(0, this.now() - startMs);

      if (!response) {
        const error: AdapterError = lastFailure ?? {
          code: "UPSTREAM_ERROR",
          message: "Unknown Scrapingdog error",
          retryable: false,
        };
        this.lastErrors.set(opts.api, {
          code: error.code,
          message: error.message,
          at: new Date(this.now()).toISOString(),
        });
        const apiRequestId = await this.store.record({
          investigationId: opts.ctx?.investigationId,
          api: opts.api,
          paramsHash,
          paramsRedacted,
          httpStatus: error.httpStatus,
          ok: false,
          credits: 0,
          durationMs,
          cacheHit: false,
          errorCode: error.code,
        });
        return {
          ok: false,
          error,
          meta: {
            api: opts.api,
            credits: 0,
            durationMs,
            cacheHit: false,
            httpStatus: error.httpStatus,
            apiRequestId,
          },
        };
      }

      const contentTypeHeader = response.headers?.["content-type"];
      const contentType =
        typeof contentTypeHeader === "string" ? contentTypeHeader : undefined;

      if (!opts.skipCache) {
        this.cache.set(paramsHash, {
          data: response.data,
          httpStatus: response.status,
          storedAt: this.now(),
        });
      }

      const apiRequestId = await this.store.record({
        investigationId: opts.ctx?.investigationId,
        api: opts.api,
        paramsHash,
        paramsRedacted,
        httpStatus: response.status,
        ok: true,
        credits: opts.credits,
        durationMs,
        cacheHit: false,
      });

      return {
        ok: true,
        data: {
          payload: response.data,
          contentType,
          httpStatus: response.status,
        },
        meta: {
          api: opts.api,
          credits: opts.credits,
          durationMs,
          cacheHit: false,
          httpStatus: response.status,
          apiRequestId,
        },
      };
    });
  }
}

let defaultClient: ScrapingdogClient | undefined;

export function getScrapingdogClient(): ScrapingdogClient {
  if (!defaultClient) {
    defaultClient = new ScrapingdogClient();
  }
  return defaultClient;
}
