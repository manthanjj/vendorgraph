import { loadEnv } from "../../config/env.js";
import { GeminiProvider } from "./gemini.js";
import { OpenAILlmProvider } from "./openai.js";
import type { LlmProvider } from "./types.js";

let cachedProvider: LlmProvider | undefined;

export function createLlmProvider(): LlmProvider {
  const env = loadEnv();
  if (env.LLM_PROVIDER === "openai") {
    return new OpenAILlmProvider();
  }
  return new GeminiProvider();
}

export function getLlmProvider(): LlmProvider {
  if (!cachedProvider) {
    cachedProvider = createLlmProvider();
  }
  return cachedProvider;
}
