export type AdapterErrorCode =
  | "ADAPTER_DISABLED"
  | "UPSTREAM_ERROR"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "INVALID_RESPONSE";

export interface AdapterError {
  code: AdapterErrorCode;
  message: string;
  retryable: boolean;
  httpStatus?: number;
}

export interface AdapterMeta {
  api: string;
  credits: number;
  durationMs: number;
  cacheHit: boolean;
  httpStatus?: number;
  apiRequestId?: string;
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

export interface AdapterContext {
  investigationId?: string;
}

export interface Adapter<TParams, TData> {
  readonly name: string;
  isEnabled(): boolean;
  isConfigured(): boolean;
  creditsFor(params: TParams): number;
  execute(params: TParams, ctx?: AdapterContext): Promise<AdapterResult<TData>>;
}
