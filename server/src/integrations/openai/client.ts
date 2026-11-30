import {
  getLlmProvider,
  OpenAILlmProvider,
} from "../../providers/llm/openai.js";
import type {
  LlmRole,
  LlmStructuredRequest,
} from "../../providers/llm/types.js";

export type OpenAIRole = LlmRole;
export type StructuredOutputRequest<TSchema extends import("zod").ZodTypeAny> =
  LlmStructuredRequest<TSchema>;

export { OpenAILlmProvider as OpenAIAdapter };

export function getOpenAIAdapter(): OpenAILlmProvider {
  return getLlmProvider() as OpenAILlmProvider;
}
