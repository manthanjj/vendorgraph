import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { loadEnv } from "../../config/env.js";
import type { LastErrorInfo } from "../../executor/executor.js";
import type { AdapterResult } from "../../registry/types.js";
import type {
  LlmProvider,
  LlmRole,
  LlmStructuredRequest,
} from "./types.js";

const RETRY_DELAYS_MS = [500, 1000, 2000] as const;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GeminiProvider implements LlmProvider {
  readonly name = "gemini";
  private readonly apiKey: string | undefined;
  private readonly baseURL: string;
  private readonly models: Record<LlmRole, string>;
  private readonly client: OpenAI | undefined;
  private readonly sleep: (ms: number) => Promise<void>;
  private lastError: LastErrorInfo | null = null;

  constructor(deps?: {
    apiKey?: string;
    baseURL?: string;
    planModel?: string;
    extractModel?: string;
    reportModel?: string;
    client?: OpenAI;
    sleep?: (ms: number) => Promise<void>;
  }) {
    const env = loadEnv();
    this.apiKey = deps?.apiKey ?? env.GEMINI_API_KEY;
    this.baseURL = deps?.baseURL ?? env.LLM_BASE_URL;
    this.sleep = deps?.sleep ?? defaultSleep;
    const plan = deps?.planModel ?? env.LLM_MODEL_PLAN;
    const extract = deps?.extractModel ?? env.LLM_MODEL_EXTRACT;
    const report = deps?.reportModel ?? env.LLM_MODEL_REPORT;

    this.models = {
      plan,
      explain: plan,
      extract,
      classify: extract,
      report,
    };

    this.client =
      deps?.client ??
      (this.apiKey
        ? new OpenAI({
            apiKey: this.apiKey,
            baseURL: this.baseURL,
          })
        : undefined);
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

  private async callChatWithBackoff(
    model: string,
    messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
    responseFormat: ReturnType<typeof zodResponseFormat>,
  ): Promise<OpenAI.Chat.Completions.ChatCompletion> {
    if (!this.client) {
      throw new Error("Gemini client not initialized");
    }

    let lastErr: unknown;
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      try {
        return await this.client.chat.completions.create({
          model,
          messages,
          response_format: responseFormat,
        });
      } catch (err) {
        lastErr = err;
        const status =
          typeof err === "object" && err !== null && "status" in err
            ? Number((err as { status?: unknown }).status)
            : undefined;
        const retryable =
          status === 429 || (status !== undefined && status >= 500);
        const delay = RETRY_DELAYS_MS[attempt];
        if (!retryable || delay === undefined) {
          throw err;
        }
        await this.sleep(delay);
      }
    }
    throw lastErr;
  }

  async parseStructured<TSchema extends z.ZodTypeAny>(
    req: LlmStructuredRequest<TSchema>,
  ): Promise<AdapterResult<z.infer<TSchema>>> {
    if (!this.isConfigured() || !this.client) {
      return {
        ok: false,
        error: {
          code: "ADAPTER_DISABLED",
          message: "GEMINI_API_KEY is not configured",
          retryable: false,
        },
      };
    }

    const startMs = Date.now();
    const model = this.modelFor(req.role);
    const responseFormat = zodResponseFormat(req.schema, req.schemaName);

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: "system", content: req.systemPrompt },
      { role: "user", content: req.userPrompt },
    ];

    try {
      let validationFailureMsg = "Invalid structured output";

      for (let validationAttempt = 0; validationAttempt < 2; validationAttempt++) {
        const completion = await this.callChatWithBackoff(
          model,
          messages,
          responseFormat,
        );

        const choice = completion.choices?.[0];
        const refusal = (choice?.message as { refusal?: string | null } | undefined)
          ?.refusal;
        if (refusal) {
          const message = `Gemini refusal: ${refusal}`;
          this.lastError = {
            code: "LLM_INVALID_OUTPUT",
            message,
            at: new Date().toISOString(),
          };
          return {
            ok: false,
            error: {
              code: "LLM_INVALID_OUTPUT",
              message,
              retryable: false,
              errorType: "schema",
            },
            meta: {
              api: this.name,
              credits: 0,
              durationMs: Math.max(0, Date.now() - startMs),
              cacheHit: false,
              modelUsed: completion.model ?? model,
            },
          };
        }

        const rawContent = choice?.message?.content;
        if (!rawContent) {
          validationFailureMsg = "Empty completion content from Gemini";
        } else {
          try {
            const parsedJson = JSON.parse(rawContent) as unknown;
            const validated = req.schema.safeParse(parsedJson);
            if (validated.success) {
              return {
                ok: true,
                data: validated.data,
                meta: {
                  api: this.name,
                  credits: 0,
                  durationMs: Math.max(0, Date.now() - startMs),
                  cacheHit: false,
                  modelUsed: completion.model ?? model,
                  tokensUsed: completion.usage?.total_tokens,
                },
              };
            }
            validationFailureMsg = validated.error.issues
              .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
              .join("; ");
          } catch (parseErr) {
            validationFailureMsg =
              parseErr instanceof Error ? parseErr.message : "Invalid JSON";
          }
        }

        // First attempt failed -> append validation error and retry once
        if (validationAttempt === 0) {
          messages.push(
            {
              role: "assistant",
              content: rawContent ?? "",
            },
            {
              role: "user",
              content: `Your previous response failed JSON/schema validation (${validationFailureMsg}). Return ONLY valid JSON matching the schema.`,
            },
          );
        }
      }

      const message = `LLM_INVALID_OUTPUT after retry: ${validationFailureMsg}`;
      this.lastError = {
        code: "LLM_INVALID_OUTPUT",
        message,
        at: new Date().toISOString(),
      };
      return {
        ok: false,
        error: {
          code: "LLM_INVALID_OUTPUT",
          message,
          retryable: false,
          errorType: "schema",
        },
        meta: {
          api: this.name,
          credits: 0,
          durationMs: Math.max(0, Date.now() - startMs),
          cacheHit: false,
          modelUsed: model,
        },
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
          message: `Gemini API error: ${message}`,
          retryable: status === 429 || (status !== undefined && status >= 500),
          httpStatus: Number.isFinite(status) ? status : undefined,
          errorType:
            status !== undefined && status >= 500 ? "http_5xx" : "http_4xx",
        },
        meta: {
          api: this.name,
          credits: 0,
          durationMs,
          cacheHit: false,
          modelUsed: model,
        },
      };
    }
  }
}
