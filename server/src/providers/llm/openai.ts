import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { loadEnv } from "../../config/env.js";
import type { LastErrorInfo } from "../../executor/executor.js";
import type { AdapterResult } from "../../registry/types.js";
import type {
  LlmProvider,
  LlmRole,
  LlmStructuredRequest,
} from "./types.js";

export class OpenAILlmProvider implements LlmProvider {
  readonly name = "openai";
  private readonly apiKey: string | undefined;
  private readonly models: Record<LlmRole, string>;
  private readonly client: OpenAI | undefined;
  private lastError: LastErrorInfo | null = null;

  constructor(deps?: {
    apiKey?: string;
    classifyModel?: string;
    explainModel?: string;
    planModel?: string;
    extractModel?: string;
    reportModel?: string;
    client?: OpenAI;
  }) {
    const env = loadEnv();
    this.apiKey = deps?.apiKey ?? env.OPENAI_API_KEY;
    const classify = deps?.classifyModel ?? env.OPENAI_MODEL_CLASSIFY;
    const explain = deps?.explainModel ?? env.OPENAI_MODEL_EXPLAIN;
    this.models = {
      classify,
      explain,
      plan: deps?.planModel ?? env.LLM_MODEL_PLAN ?? explain,
      extract: deps?.extractModel ?? env.LLM_MODEL_EXTRACT ?? classify,
      report: deps?.reportModel ?? env.LLM_MODEL_REPORT ?? explain,
    };
    this.client =
      deps?.client ??
      (this.apiKey ? new OpenAI({ apiKey: this.apiKey }) : undefined);
  }

  isEnabled(): boolean {
    return true;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  getLastError(): LastErrorInfo | null {
    return this.lastError;
  }

  modelFor(role: LlmRole): string {
    return this.models[role];
  }

  async parseStructured<TSchema extends z.ZodTypeAny>(
    req: LlmStructuredRequest<TSchema>,
  ): Promise<AdapterResult<z.infer<TSchema>>> {
    if (!this.isConfigured() || !this.client) {
      return {
        ok: false,
        error: {
          code: "ADAPTER_DISABLED",
          message: "OPENAI_API_KEY is not configured",
          retryable: false,
        },
      };
    }

    const startMs = Date.now();
    const model = this.modelFor(req.role);

    try {
      const response = await this.client.responses.parse({
        model,
        instructions: req.systemPrompt,
        input: req.userPrompt,
        text: {
          format: zodTextFormat(req.schema, req.schemaName),
        },
      });

      const durationMs = Math.max(0, Date.now() - startMs);

      if (response.status === "incomplete") {
        const message = `OpenAI response incomplete: ${response.incomplete_details?.reason ?? "unknown"}`;
        this.lastError = {
          code: "UPSTREAM_ERROR",
          message,
          at: new Date().toISOString(),
        };
        return {
          ok: false,
          error: {
            code: "UPSTREAM_ERROR",
            message,
            retryable: true,
            errorType: "http_5xx",
          },
          meta: { api: this.name, credits: 0, durationMs, cacheHit: false },
        };
      }

      for (const item of response.output ?? []) {
        if (item.type === "message") {
          for (const content of item.content ?? []) {
            if (content.type === "refusal") {
              const message = `OpenAI refusal: ${content.refusal}`;
              this.lastError = {
                code: "INVALID_RESPONSE",
                message,
                at: new Date().toISOString(),
              };
              return {
                ok: false,
                error: {
                  code: "INVALID_RESPONSE",
                  message,
                  retryable: false,
                  errorType: "schema",
                },
                meta: { api: this.name, credits: 0, durationMs, cacheHit: false },
              };
            }
          }
        }
      }

      if (
        response.output_parsed === null ||
        response.output_parsed === undefined
      ) {
        const message = "OpenAI returned no parsed structured output";
        this.lastError = {
          code: "INVALID_RESPONSE",
          message,
          at: new Date().toISOString(),
        };
        return {
          ok: false,
          error: {
            code: "INVALID_RESPONSE",
            message,
            retryable: false,
            errorType: "schema",
          },
          meta: { api: this.name, credits: 0, durationMs, cacheHit: false },
        };
      }

      const validated = req.schema.safeParse(response.output_parsed);
      if (!validated.success) {
        const message = "OpenAI structured output failed local Zod validation";
        this.lastError = {
          code: "INVALID_RESPONSE",
          message,
          at: new Date().toISOString(),
        };
        return {
          ok: false,
          error: {
            code: "INVALID_RESPONSE",
            message,
            retryable: false,
            errorType: "schema",
          },
          meta: { api: this.name, credits: 0, durationMs, cacheHit: false },
        };
      }

      return {
        ok: true,
        data: validated.data,
        meta: { api: this.name, credits: 0, durationMs, cacheHit: false },
      };
    } catch (err) {
      const durationMs = Math.max(0, Date.now() - startMs);
      const message = err instanceof Error ? err.message : String(err);
      const status =
        typeof err === "object" && err !== null && "status" in err
          ? Number((err as { status?: unknown }).status)
          : undefined;
      const code = status === 429 ? "RATE_LIMITED" : "UPSTREAM_ERROR";
      this.lastError = {
        code,
        message,
        at: new Date().toISOString(),
      };
      return {
        ok: false,
        error: {
          code,
          message: `OpenAI API error: ${message}`,
          retryable: status === 429 || (status !== undefined && status >= 500),
          httpStatus: Number.isFinite(status) ? status : undefined,
          errorType:
            status !== undefined && status >= 500 ? "http_5xx" : "http_4xx",
        },
        meta: { api: this.name, credits: 0, durationMs, cacheHit: false },
      };
    }
  }
}

let defaultLlmProvider: LlmProvider | undefined;

export function getLlmProvider(): LlmProvider {
  if (!defaultLlmProvider) {
    defaultLlmProvider = new OpenAILlmProvider();
  }
  return defaultLlmProvider;
}
