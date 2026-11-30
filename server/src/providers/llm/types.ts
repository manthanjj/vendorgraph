import type { z } from "zod";
import type { LastErrorInfo } from "../../executor/executor.js";
import type { AdapterResult } from "../../registry/types.js";

export type LlmRole = "plan" | "extract" | "report" | "classify" | "explain";

export interface LlmStructuredRequest<TSchema extends z.ZodTypeAny> {
  role: LlmRole;
  schemaName: string;
  schema: TSchema;
  systemPrompt: string;
  userPrompt: string;
}

export interface LlmProvider {
  readonly name: string;
  isEnabled(): boolean;
  isConfigured(): boolean;
  modelFor(role: LlmRole): string;
  getLastError(): LastErrorInfo | null;
  parseStructured<TSchema extends z.ZodTypeAny>(
    req: LlmStructuredRequest<TSchema>,
  ): Promise<AdapterResult<z.infer<TSchema>>>;
}
