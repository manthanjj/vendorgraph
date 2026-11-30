import type { z } from "zod";

export type Maturity =
  | "DISCOVERED"
  | "DOCUMENTED"
  | "IMPLEMENTED"
  | "TESTED"
  | "LIVE_VERIFIED"
  | "PRODUCTION_READY";

export type ApiProvider =
  | "scrapingdog"
  | "eodhd"
  | "frankfurter"
  | "openalex"
  | "semantic_scholar"
  | "nominatim"
  | "wayback"
  | "dns"
  | "openai";

export type ApiCategory =
  | "web"
  | "search"
  | "local"
  | "news"
  | "trends"
  | "commerce"
  | "quick_commerce"
  | "finance"
  | "social"
  | "video"
  | "jobs"
  | "academic"
  | "travel"
  | "ai"
  | "other";

export type NormalizedRecordKind =
  | "listing"
  | "price"
  | "article"
  | "review"
  | "quote"
  | "page"
  | "paper"
  | "flight"
  | "hotel"
  | "post"
  | "job"
  | "profile"
  | "image";

export interface NormalizedRecord {
  kind: NormalizedRecordKind;
  title?: string;
  url?: string;
  publisher?: string;
  publishedAt?: string;
  entityName?: string;
  data: Record<string, unknown>;
}

export interface NormalizeContext {
  registryId: string;
  sessionId?: string;
  taskId?: string;
  retrievedAt: Date;
}

export type ExecErrorType =
  | "timeout"
  | "http_4xx"
  | "http_5xx"
  | "network"
  | "schema"
  | "budget"
  | "breaker_open";

export type AdapterErrorCode =
  | "ADAPTER_DISABLED"
  | "UPSTREAM_ERROR"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "INVALID_RESPONSE"
  | "LLM_INVALID_OUTPUT"
  | "BUDGET_EXCEEDED"
  | "BREAKER_OPEN";

export interface AdapterError {
  code: AdapterErrorCode;
  message: string;
  retryable: boolean;
  httpStatus?: number;
  errorType?: ExecErrorType;
}

export interface AdapterMeta {
  api: string;
  registryId?: string;
  credits: number;
  durationMs: number;
  cacheHit: boolean;
  retryCount?: number;
  httpStatus?: number;
  apiRequestId?: string;
  fallbackFrom?: string;
  modelUsed?: string;
  tokensUsed?: number;
}

export type AdapterResult<T> =
  | {
      ok: true;
      data: T;
      meta: AdapterMeta;
    }
  | {
      ok: false;
      error: AdapterError;
      meta?: Partial<AdapterMeta>;
    };

export type ExecResult<T> = AdapterResult<T>;

export interface AdapterContext {
  investigationId?: string;
  sessionId?: string;
  taskId?: string;
}

export interface Adapter<TParams, TData> {
  readonly name: string;
  isEnabled(): boolean;
  isConfigured(): boolean;
  creditsFor(params: TParams): number;
  execute(params: TParams, ctx?: AdapterContext): Promise<AdapterResult<TData>>;
}

export interface ApiSpec<I = unknown, O = unknown> {
  id: string;
  name: string;
  provider: ApiProvider;
  category: ApiCategory;
  capabilities: string[];
  description: string;
  docsUrl: string;
  statusUrl?: string;
  checkedAt: string;
  reviewedBy?: string;
  method: "GET" | "POST";
  baseUrl?: string;
  endpoint: string;
  auth: "query_api_key" | "header" | "none";
  input: z.ZodType<unknown, z.ZodTypeDef, I>;
  sampleInput: I;
  creditCost: (input: I) => number;
  output: z.ZodType<O, z.ZodTypeDef, unknown>;
  normalize: (o: O, ctx: NormalizeContext) => NormalizedRecord[];
  timeoutMs: number;
  maxRetries: number;
  fallbacks?: string[];
  responseType?: "json" | "html" | "binary";
  inScope: boolean;
  outOfScopeReason?: string;
  creditCostUnverified?: boolean;
}
