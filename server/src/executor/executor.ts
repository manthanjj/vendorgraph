import crypto from "node:crypto";
import axios, { AxiosError, type AxiosInstance, type AxiosResponse } from "axios";
import pLimit from "p-limit";
import { loadEnv } from "../config/env.js";
import type {
  AdapterContext,
  AdapterError,
  AdapterResult,
  ApiProvider,
  ApiSpec,
  ExecErrorType,
  ExecResult,
} from "../registry/types.js";
import type { SessionBudget } from "./budget.js";
import { CircuitBreakerRegistry } from "./circuit-breaker.js";
import {
  type ApiRequestStore,
  type CacheStore,
  type IntegrationStateStore,
  PrismaApiRequestStore,
  MemoryCacheStore,
  PrismaCacheStore,
  PrismaIntegrationStateStore,
} from "./stores.js";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const RETRY_DELAYS_MS = [500, 1000, 2000] as const;

export interface CacheEntry<T = unknown> {
  data: T;
  httpStatus: number;
  contentType?: string;
  storedAt: number;
}

export interface LastErrorInfo {
  code: string;
  message: string;
  at: string;
}

export interface ExecContext extends AdapterContext {
  budget?: SessionBudget;
  sessionDedupe?: Map<string, ExecResult<unknown>>;
  isSmoke?: boolean;
  skipCache?: boolean;
}

export interface RawHttpOptions {
  api: string;
  registryId?: string;
  provider: ApiProvider;
  baseURL?: string;
  method?: "GET" | "POST";
  endpoint: string;
  params: Record<string, string | number | boolean | undefined>;
  secretParam?: { key: string; value: string };
  headers?: Record<string, string>;
  credits: number;
  timeoutMs: number;
  maxRetries?: number;
  responseType?: "json" | "text" | "arraybuffer";
  ctx?: ExecContext;
}

export function canonicalizeParams(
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
  id: string,
  params: Record<string, string | number | boolean | undefined>,
): { paramsHash: string; paramsRedacted: Record<string, unknown> } {
  const canonical = canonicalizeParams(params);
  const paramsHash = crypto
    .createHash("sha256")
    .update(`${id}:${JSON.stringify(canonical)}`)
    .digest("hex");
  const paramsRedacted: Record<string, unknown> = {
    ...canonical,
    api_key: "[REDACTED]",
  };
  return { paramsHash, paramsRedacted };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number | undefined): boolean {
  if (status === undefined) return true;
  if (status === 429) return true;
  return status >= 500 && status <= 599;
}

export function classifyHttpFailure(err: unknown): AdapterError {
  if (
    err instanceof AxiosError ||
    (typeof err === "object" && err !== null && "isAxiosError" in err)
  ) {
    const axiosErr = err as AxiosError;
    if (axiosErr.code === "ECONNABORTED" || axiosErr.code === "ETIMEDOUT") {
      return {
        code: "TIMEOUT",
        message: `Request timed out (${axiosErr.message})`,
        retryable: true,
        errorType: "timeout",
      };
    }
    const status = axiosErr.response?.status;
    if (status === 429) {
      return {
        code: "RATE_LIMITED",
        message: "Rate limit exceeded (HTTP 429)",
        retryable: true,
        httpStatus: 429,
        errorType: "http_4xx",
      };
    }
    if (status !== undefined) {
      const retryable = isRetryableStatus(status);
      const errorType: ExecErrorType =
        status >= 500 ? "http_5xx" : "http_4xx";
      return {
        code: "UPSTREAM_ERROR",
        message: `HTTP ${status}: ${axiosErr.message}`,
        retryable,
        httpStatus: status,
        errorType,
      };
    }
    return {
      code: "UPSTREAM_ERROR",
      message: `Network error: ${axiosErr.message}`,
      retryable: true,
      errorType: "network",
    };
  }

  return {
    code: "UPSTREAM_ERROR",
    message: err instanceof Error ? err.message : String(err),
    retryable: false,
    errorType: "network",
  };
}

export interface ExecutorDeps {
  http?: AxiosInstance;
  store?: ApiRequestStore;
  stateStore?: IntegrationStateStore;
  cacheStore?: CacheStore;
  breaker?: CircuitBreakerRegistry;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  scrapingdogConcurrency?: number;
  providerApiKeys?: Partial<Record<ApiProvider, string | undefined>>;
  nominatimUserAgent?: string;
}

export class Executor {
  private readonly http: AxiosInstance;
  private readonly store: ApiRequestStore;
  private readonly stateStore: IntegrationStateStore;
  private readonly cacheStore: CacheStore;
  private readonly breaker: CircuitBreakerRegistry;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly lastErrors = new Map<string, LastErrorInfo>();
  private readonly providerLimits: Map<ApiProvider, ReturnType<typeof pLimit>>;
  private readonly providerLastCallAt = new Map<ApiProvider, number>();
  private readonly providerApiKeys: Partial<Record<ApiProvider, string | undefined>>;
  private readonly nominatimUserAgent: string | undefined;

  constructor(deps: ExecutorDeps = {}) {
    const env = loadEnv();
    this.http = deps.http ?? axios.create();
    this.store = deps.store ?? new PrismaApiRequestStore();
    // Under the test runner, never touch the real database for cache/state:
    // persisted cache entries from earlier runs would make tests flaky.
    const inTests = Boolean(process.env.VITEST);
    this.stateStore =
      deps.stateStore ??
      (inTests
        ? { recordOutcome: async () => {} }
        : new PrismaIntegrationStateStore());
    this.cacheStore =
      deps.cacheStore ??
      (inTests ? new MemoryCacheStore() : new PrismaCacheStore());
    this.breaker = deps.breaker ?? new CircuitBreakerRegistry(5, 60_000, deps.now);
    this.sleep = deps.sleep ?? defaultSleep;
    this.now = deps.now ?? Date.now;

    const sdConcurrency =
      deps.scrapingdogConcurrency ?? env.SCRAPINGDOG_CONCURRENCY;
    this.providerLimits = new Map<ApiProvider, ReturnType<typeof pLimit>>([
      ["scrapingdog", pLimit(sdConcurrency)],
      ["nominatim", pLimit(1)],
      ["semantic_scholar", pLimit(1)],
    ]);

    this.providerApiKeys = {
      scrapingdog: env.SCRAPINGDOG_API_KEY,
      openai: env.OPENAI_API_KEY,
      eodhd: env.EODHD_API_KEY,
      openalex: env.OPENALEX_API_KEY,
      semantic_scholar: env.SEMANTIC_SCHOLAR_API_KEY,
      ...deps.providerApiKeys,
    };
    this.nominatimUserAgent =
      deps.nominatimUserAgent ?? env.NOMINATIM_USER_AGENT;
  }

  private limitFor(provider: ApiProvider): ReturnType<typeof pLimit> {
    let limiter = this.providerLimits.get(provider);
    if (!limiter) {
      limiter = pLimit(3);
      this.providerLimits.set(provider, limiter);
    }
    return limiter;
  }

  getLastError(idOrApi: string): LastErrorInfo | null {
    return this.lastErrors.get(idOrApi) ?? null;
  }

  getBreakerState(registryId: string) {
    return this.breaker.getState(registryId);
  }

  async executeRaw<T>(
    opts: RawHttpOptions,
  ): Promise<
    AdapterResult<{ payload: T; contentType?: string; httpStatus: number }>
  > {
    const keyId = opts.registryId ?? opts.api;
    const { paramsHash, paramsRedacted } = computeParamsHash(
      keyId,
      opts.params,
    );
    const startMs = this.now();

    // 1. In-session dedupe
    if (opts.ctx?.sessionDedupe) {
      const deduped = opts.ctx.sessionDedupe.get(paramsHash);
      if (deduped) {
        return deduped as AdapterResult<{
          payload: T;
          contentType?: string;
          httpStatus: number;
        }>;
      }
    }

    // 2. Circuit breaker check
    if (opts.registryId && !this.breaker.canExecute(opts.registryId)) {
      const durationMs = Math.max(0, this.now() - startMs);
      const error: AdapterError = {
        code: "BREAKER_OPEN",
        message: `Circuit breaker is OPEN for ${opts.registryId}`,
        retryable: true,
        errorType: "breaker_open",
      };
      const apiRequestId = await this.store.record({
        investigationId: opts.ctx?.investigationId,
        taskId: opts.ctx?.taskId,
        registryId: opts.registryId,
        api: opts.api,
        paramsHash,
        paramsRedacted,
        ok: false,
        credits: 0,
        durationMs,
        cacheHit: false,
        errorCode: error.code,
        errorType: "breaker_open",
      });
      return {
        ok: false,
        error,
        meta: {
          api: opts.api,
          registryId: opts.registryId,
          credits: 0,
          durationMs,
          cacheHit: false,
          apiRequestId,
        },
      };
    }

    // 3. 24h cache lookup (in-memory first, then persistent Postgres ApiCache)
    if (!opts.ctx?.skipCache) {
      let cached = this.cache.get(paramsHash);
      if (cached && this.now() - cached.storedAt >= CACHE_TTL_MS) {
        cached = undefined;
      }
      if (!cached) {
        const persisted = await this.cacheStore.get(
          paramsHash,
          CACHE_TTL_MS,
          this.now(),
        );
        if (persisted) {
          cached = {
            data: persisted.data,
            httpStatus: persisted.httpStatus,
            contentType: persisted.contentType,
            storedAt: persisted.storedAt,
          };
          this.cache.set(paramsHash, cached);
        }
      }
      if (cached) {
        const durationMs = Math.max(0, this.now() - startMs);
        const apiRequestId = await this.store.record({
          investigationId: opts.ctx?.investigationId,
          taskId: opts.ctx?.taskId,
          registryId: opts.registryId,
          api: opts.api,
          paramsHash,
          paramsRedacted,
          httpStatus: cached.httpStatus,
          ok: true,
          credits: 0,
          durationMs,
          cacheHit: true,
        });
        const cachedResult: AdapterResult<{
          payload: T;
          contentType?: string;
          httpStatus: number;
        }> = {
          ok: true,
          data: {
            payload: cached.data as T,
            contentType: cached.contentType,
            httpStatus: cached.httpStatus,
          },
          meta: {
            api: opts.api,
            registryId: opts.registryId,
            credits: 0,
            durationMs,
            cacheHit: true,
            httpStatus: cached.httpStatus,
            apiRequestId,
          },
        };
        opts.ctx?.sessionDedupe?.set(paramsHash, cachedResult);
        return cachedResult;
      }
    }

    // 4. Budget reservation
    if (opts.ctx?.budget && !opts.ctx.budget.reserve(opts.credits)) {
      const durationMs = Math.max(0, this.now() - startMs);
      const error: AdapterError = {
        code: "BUDGET_EXCEEDED",
        message: `Insufficient budget: need ${opts.credits}, remaining ${opts.ctx.budget.remaining()}`,
        retryable: false,
        errorType: "budget",
      };
      const apiRequestId = await this.store.record({
        investigationId: opts.ctx?.investigationId,
        taskId: opts.ctx?.taskId,
        registryId: opts.registryId,
        api: opts.api,
        paramsHash,
        paramsRedacted,
        ok: false,
        credits: 0,
        durationMs,
        cacheHit: false,
        errorCode: error.code,
        errorType: "budget",
      });
      return {
        ok: false,
        error,
        meta: {
          api: opts.api,
          registryId: opts.registryId,
          credits: 0,
          durationMs,
          cacheHit: false,
          apiRequestId,
        },
      };
    }

    // 5. Execute with per-provider concurrency & retries
    const limiter = this.limitFor(opts.provider);
    return limiter(async () => {
      const maxRetries = opts.maxRetries ?? RETRY_DELAYS_MS.length;
      let lastFailure: AdapterError | undefined;
      let response: AxiosResponse<T> | undefined;
      let retryCount = 0;

      const queryParams: Record<string, string | number | boolean> = {
        ...canonicalizeParams(opts.params),
      };
      if (opts.secretParam) {
        queryParams[opts.secretParam.key] = opts.secretParam.value;
      }

      // Enforce 1 req/s app-wide pacing for Nominatim and Semantic Scholar
      if (
        opts.provider === "nominatim" ||
        opts.provider === "semantic_scholar"
      ) {
        const lastAt = this.providerLastCallAt.get(opts.provider);
        if (lastAt !== undefined) {
          const elapsed = this.now() - lastAt;
          if (elapsed < 1000) {
            await this.sleep(1000 - elapsed);
          }
        }
        this.providerLastCallAt.set(opts.provider, this.now());
      }

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const url = opts.baseURL
            ? `${opts.baseURL.replace(/\/$/, "")}${opts.endpoint}`
            : opts.endpoint;
          const method = opts.method ?? "GET";
          const reqConfig = {
            params: queryParams,
            headers: opts.headers,
            timeout: opts.timeoutMs,
            responseType: opts.responseType ?? "json",
          };
          response =
            method === "GET" && typeof this.http.get === "function"
              ? await this.http.get<T>(url, reqConfig)
              : await this.http.request<T>({
                  method,
                  url,
                  ...reqConfig,
                });
          break;
        } catch (err) {
          lastFailure = classifyHttpFailure(err);
          const delay =
            RETRY_DELAYS_MS[attempt] ??
            RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1]!;
          if (!lastFailure.retryable || attempt >= maxRetries) {
            break;
          }
          retryCount += 1;
          await this.sleep(delay);
        }
      }

      const durationMs = Math.max(0, this.now() - startMs);

      if (!response) {
        opts.ctx?.budget?.refund(opts.credits);
        const error: AdapterError = lastFailure ?? {
          code: "UPSTREAM_ERROR",
          message: "Unknown upstream error",
          retryable: false,
          errorType: "network",
        };
        this.lastErrors.set(keyId, {
          code: error.code,
          message: error.message,
          at: new Date(this.now()).toISOString(),
        });
        if (opts.registryId) {
          this.breaker.recordFailure(opts.registryId);
          await this.stateStore.recordOutcome({
            registryId: opts.registryId,
            ok: false,
            at: new Date(this.now()),
            isSmoke: opts.ctx?.isSmoke,
          });
        }
        const apiRequestId = await this.store.record({
          investigationId: opts.ctx?.investigationId,
          taskId: opts.ctx?.taskId,
          registryId: opts.registryId,
          api: opts.api,
          paramsHash,
          paramsRedacted,
          httpStatus: error.httpStatus,
          ok: false,
          credits: 0,
          durationMs,
          cacheHit: false,
          retryCount,
          errorCode: error.code,
          errorType: error.errorType,
        });
        return {
          ok: false,
          error,
          meta: {
            api: opts.api,
            registryId: opts.registryId,
            credits: 0,
            durationMs,
            cacheHit: false,
            retryCount,
            httpStatus: error.httpStatus,
            apiRequestId,
          },
        };
      }

      const contentTypeHeader = response.headers?.["content-type"];
      const contentType =
        typeof contentTypeHeader === "string" ? contentTypeHeader : undefined;

      if (!opts.ctx?.skipCache) {
        const storedAt = this.now();
        this.cache.set(paramsHash, {
          data: response.data,
          httpStatus: response.status,
          contentType,
          storedAt,
        });
        await this.cacheStore.set({
          paramsHash,
          api: opts.api,
          data: response.data,
          contentType,
          httpStatus: response.status,
          storedAt,
        });
      }

      if (opts.registryId) {
        this.breaker.recordSuccess(opts.registryId);
        await this.stateStore.recordOutcome({
          registryId: opts.registryId,
          ok: true,
          at: new Date(this.now()),
          isSmoke: opts.ctx?.isSmoke,
        });
      }

      const apiRequestId = await this.store.record({
        investigationId: opts.ctx?.investigationId,
        taskId: opts.ctx?.taskId,
        registryId: opts.registryId,
        api: opts.api,
        paramsHash,
        paramsRedacted,
        httpStatus: response.status,
        ok: true,
        credits: opts.credits,
        durationMs,
        cacheHit: false,
        retryCount,
      });

      const okResult: AdapterResult<{
        payload: T;
        contentType?: string;
        httpStatus: number;
      }> = {
        ok: true,
        data: {
          payload: response.data,
          contentType,
          httpStatus: response.status,
        },
        meta: {
          api: opts.api,
          registryId: opts.registryId,
          credits: opts.credits,
          durationMs,
          cacheHit: false,
          retryCount,
          httpStatus: response.status,
          apiRequestId,
        },
      };
      opts.ctx?.sessionDedupe?.set(paramsHash, okResult);
      return okResult;
    });
  }

  async executeSpec<I, O>(
    spec: ApiSpec<I, O>,
    rawInput: I,
    ctx?: ExecContext,
  ): Promise<ExecResult<O>> {
    if (!spec.inScope) {
      return {
        ok: false,
        error: {
          code: "ADAPTER_DISABLED",
          message: spec.outOfScopeReason ?? `${spec.id} is out of scope`,
          retryable: false,
        },
      };
    }

    const parsedInput = spec.input.safeParse(rawInput);
    if (!parsedInput.success) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESPONSE",
          message: `Invalid input for ${spec.id}: ${parsedInput.error.message}`,
          retryable: false,
          errorType: "schema",
        },
      };
    }

    let secretParam: { key: string; value: string } | undefined;
    const headers: Record<string, string> = {};

    if (spec.auth === "query_api_key") {
      const apiKey = this.providerApiKeys[spec.provider];
      if (!apiKey) {
        return {
          ok: false,
          error: {
            code: "ADAPTER_DISABLED",
            message: `API key for provider ${spec.provider} is not configured`,
            retryable: false,
          },
        };
      }
      const keyParam = spec.provider === "eodhd" ? "api_token" : "api_key";
      secretParam = { key: keyParam, value: apiKey };
    } else if (spec.auth === "header") {
      const apiKey = this.providerApiKeys[spec.provider];
      if (!apiKey) {
        return {
          ok: false,
          error: {
            code: "ADAPTER_DISABLED",
            message: `API key for provider ${spec.provider} is not configured`,
            retryable: false,
          },
        };
      }
      headers["x-api-key"] = apiKey;
    }

    if (spec.provider === "nominatim") {
      if (!this.nominatimUserAgent) {
        return {
          ok: false,
          error: {
            code: "ADAPTER_DISABLED",
            message: "NOMINATIM_USER_AGENT is not configured",
            retryable: false,
          },
        };
      }
      headers["User-Agent"] = this.nominatimUserAgent;
    }

    const baseURL =
      spec.baseUrl ??
      (spec.provider === "scrapingdog" ? "https://api.scrapingdog.com" : undefined);

    const inputObj = {
      ...(parsedInput.data as Record<string, string | number | boolean | undefined>),
    };
    let resolvedEndpoint = spec.endpoint;
    if (resolvedEndpoint.includes("{symbol}") && typeof inputObj.symbol === "string") {
      resolvedEndpoint = resolvedEndpoint.replace(
        "{symbol}",
        encodeURIComponent(inputObj.symbol),
      );
      delete inputObj.symbol;
    }

    const rawRes = await this.executeRaw<unknown>({
      api: spec.id,
      registryId: spec.id,
      provider: spec.provider,
      baseURL,
      method: spec.method,
      endpoint: resolvedEndpoint,
      params: inputObj,
      secretParam,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      credits: spec.creditCost(parsedInput.data as I),
      timeoutMs: spec.timeoutMs,
      maxRetries: spec.maxRetries,
      responseType:
        spec.responseType === "binary"
          ? "arraybuffer"
          : spec.responseType === "html"
            ? "text"
            : spec.responseType,
      ctx,
    });

    if (!rawRes.ok) return rawRes;

    const parsedOutput = spec.output.safeParse(rawRes.data.payload);
    if (!parsedOutput.success) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESPONSE",
          message: `Output schema validation failed for ${spec.id}`,
          retryable: false,
          httpStatus: rawRes.data.httpStatus,
          errorType: "schema",
        },
        meta: rawRes.meta,
      };
    }

    return {
      ok: true,
      data: parsedOutput.data,
      meta: rawRes.meta,
    };
  }

  async executeWithFallback<I, O>(
    primary: ApiSpec<I, O>,
    input: I,
    ctx: ExecContext | undefined,
    lookupSpec: (id: string) => ApiSpec<unknown, unknown> | undefined,
  ): Promise<ExecResult<O>> {
    const primaryRes = await this.executeSpec(primary, input, ctx);
    if (primaryRes.ok) return primaryRes;

    for (const fallbackId of primary.fallbacks ?? []) {
      const fbSpec = lookupSpec(fallbackId);
      if (!fbSpec) continue;
      const fbRes = await this.executeSpec(
        fbSpec as ApiSpec<I, O>,
        input,
        ctx,
      );
      if (fbRes.ok) {
        return {
          ...fbRes,
          meta: {
            ...fbRes.meta,
            fallbackFrom: primary.id,
          },
        };
      }
    }

    return primaryRes;
  }
}

let defaultExecutor: Executor | undefined;

export function getExecutor(): Executor {
  if (!defaultExecutor) {
    defaultExecutor = new Executor();
  }
  return defaultExecutor;
}
