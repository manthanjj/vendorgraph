import axios, { type AxiosInstance } from "axios";
import { loadEnv } from "../../config/env.js";
import {
  computeParamsHash,
  Executor,
  type LastErrorInfo,
} from "../../executor/executor.js";
import type { ApiRequestStore } from "../../executor/stores.js";
import type { AdapterContext, AdapterResult } from "../adapter.js";

const SCRAPINGDOG_BASE_URL = "https://api.scrapingdog.com";

export const PLAIN_TIMEOUT_MS = 30_000;
export const JS_OR_SCREENSHOT_TIMEOUT_MS = 60_000;

export { computeParamsHash, type LastErrorInfo };
export type { ApiRequestLogInput, ApiRequestStore } from "../../executor/stores.js";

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
  private readonly executor: Executor;

  constructor(deps: ScrapingdogClientDeps = {}) {
    const env = loadEnv();
    this.apiKey = deps.apiKey ?? env.SCRAPINGDOG_API_KEY;
    const http =
      deps.http ??
      axios.create({
        baseURL: SCRAPINGDOG_BASE_URL,
      });
    this.executor = new Executor({
      http,
      store: deps.store,
      sleep: deps.sleep,
      now: deps.now,
      scrapingdogConcurrency: deps.concurrency ?? env.SCRAPINGDOG_CONCURRENCY,
      providerApiKeys: { scrapingdog: this.apiKey },
    });
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  getLastError(api: string): LastErrorInfo | null {
    return this.executor.getLastError(api);
  }

  async request<T>(
    opts: ScrapingdogRequestOptions,
  ): Promise<
    AdapterResult<{ payload: T; contentType?: string; httpStatus: number }>
  > {
    if (!this.isConfigured() || !this.apiKey) {
      return {
        ok: false,
        error: {
          code: "ADAPTER_DISABLED",
          message: "SCRAPINGDOG_API_KEY is not configured",
          retryable: false,
        },
      };
    }

    return this.executor.executeRaw<T>({
      api: opts.api,
      provider: "scrapingdog",
      method: "GET",
      endpoint: opts.endpoint,
      params: opts.params,
      secretParam: { key: "api_key", value: this.apiKey },
      credits: opts.credits,
      timeoutMs: opts.timeoutMs,
      responseType: opts.responseType,
      ctx: opts.ctx ? { ...opts.ctx, skipCache: opts.skipCache } : { skipCache: opts.skipCache },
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
