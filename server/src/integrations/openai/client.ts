import { getLlmProvider } from "../../providers/llm/factory.js";
import { OpenAILlmProvider } from "../../providers/llm/openai.js";
import type {
  LlmProvider,
  LlmRole,
  LlmStructuredRequest,
} from "../../providers/llm/types.js";

export type OpenAIRole = LlmRole;
export type StructuredOutputRequest<TSchema extends import("zod").ZodTypeAny> =
  LlmStructuredRequest<TSchema>;

export { OpenAILlmProvider as OpenAIAdapter };

export function getOpenAIAdapter(): LlmProvider {
  return getLlmProvider();
}
