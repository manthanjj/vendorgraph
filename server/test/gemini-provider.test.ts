import type OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { GeminiProvider } from "../src/providers/llm/gemini.js";

const SampleSchema = z.object({
  answer: z.string().min(1),
  confidence: z.number().min(0).max(1),
});

function makeCompletion(content: string, model = "gemini-3.6-flash") {
  return {
    id: "chatcmpl_1",
    model,
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
  };
}

describe("GeminiProvider (OpenAI-compatible chat.completions)", () => {
  it("parses valid structured JSON on first attempt", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeCompletion(JSON.stringify({ answer: "Jaipur", confidence: 0.9 })),
      );

    const provider = new GeminiProvider({
      apiKey: "test-key",
      client: { chat: { completions: { create: createMock } } } as unknown as OpenAI,
      sleep: async () => {},
    });

    const res = await provider.parseStructured({
      role: "plan",
      schemaName: "sample",
      schema: SampleSchema,
      systemPrompt: "Return JSON",
      userPrompt: "Capital of Rajasthan?",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual({ answer: "Jaipur", confidence: 0.9 });
      expect(res.meta.modelUsed).toBe("gemini-3.6-flash");
    }
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("retries once with validation error appended when first output fails Zod, then succeeds", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeCompletion(JSON.stringify({ answer: "", confidence: 5 })), // fails min(1) and max(1)
      )
      .mockResolvedValueOnce(
        makeCompletion(JSON.stringify({ answer: "Jaipur", confidence: 0.85 })),
      );

    const provider = new GeminiProvider({
      apiKey: "test-key",
      client: { chat: { completions: { create: createMock } } } as unknown as OpenAI,
      sleep: async () => {},
    });

    const res = await provider.parseStructured({
      role: "extract",
      schemaName: "sample",
      schema: SampleSchema,
      systemPrompt: "Return JSON",
      userPrompt: "Test",
    });

    expect(res.ok).toBe(true);
    expect(createMock).toHaveBeenCalledTimes(2);
    const secondCallMsgs = createMock.mock.calls[1]?.[0]?.messages as Array<{
      role: string;
      content: string;
    }>;
    expect(secondCallMsgs.some((m) => m.content.includes("failed JSON/schema validation"))).toBe(true);
  });

  it("returns LLM_INVALID_OUTPUT when output fails validation twice", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce(makeCompletion("not-json"))
      .mockResolvedValueOnce(makeCompletion("{still-bad"));

    const provider = new GeminiProvider({
      apiKey: "test-key",
      client: { chat: { completions: { create: createMock } } } as unknown as OpenAI,
      sleep: async () => {},
    });

    const res = await provider.parseStructured({
      role: "report",
      schemaName: "sample",
      schema: SampleSchema,
      systemPrompt: "Return JSON",
      userPrompt: "Test",
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("LLM_INVALID_OUTPUT");
      expect(res.error.retryable).toBe(false);
    }
    expect(createMock).toHaveBeenCalledTimes(2);
  });

  it("handles 429 rate limit with backoff and succeeds on retry", async () => {
    const delays: number[] = [];
    const rateLimitErr = Object.assign(new Error("429 Too Many Requests"), {
      status: 429,
    });

    const createMock = vi
      .fn()
      .mockRejectedValueOnce(rateLimitErr)
      .mockResolvedValueOnce(
        makeCompletion(JSON.stringify({ answer: "ok", confidence: 1 })),
      );

    const provider = new GeminiProvider({
      apiKey: "test-key",
      client: { chat: { completions: { create: createMock } } } as unknown as OpenAI,
      sleep: async (ms) => {
        delays.push(ms);
      },
    });

    const res = await provider.parseStructured({
      role: "plan",
      schemaName: "sample",
      schema: SampleSchema,
      systemPrompt: "Return JSON",
      userPrompt: "Test",
    });

    expect(res.ok).toBe(true);
    expect(delays).toEqual([500]);
    expect(createMock).toHaveBeenCalledTimes(2);
  });
});
