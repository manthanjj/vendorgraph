import { describe, expect, it } from "vitest";
import { HealthResponseSchema } from "@vendorgraph/shared";
import { parseEnv } from "../src/config/env.js";

describe("server scaffold", () => {
  it("parses default env values cleanly", () => {
    const env = parseEnv({ GEMINI_API_KEY: "test-gemini-key" });
    expect(env.PORT).toBe(4000);
    expect(env.WEB_ORIGIN).toBe("http://localhost:5173");
    expect(env.LLM_PROVIDER).toBe("gemini");
    expect(env.LLM_MODEL_PLAN).toBe("gemini-3.6-flash");
    expect(env.LLM_MODEL_EXTRACT).toBe("gemini-3.5-flash-lite");
    expect(env.DEFAULT_BUDGET_CREDITS).toBe(150);
    expect(env.ENABLE_GOOGLE_JOBS).toBe(false);
  });

  it("rejects missing GEMINI_API_KEY when LLM_PROVIDER=gemini", () => {
    expect(() => parseEnv({})).toThrow(/GEMINI_API_KEY is required/);
  });

  it("rejects invalid PORT with a clear message", () => {
    expect(() => parseEnv({ PORT: "not-a-number" })).toThrow(
      /Invalid environment configuration/,
    );
  });

  it("validates HealthResponseSchema", () => {
    expect(HealthResponseSchema.parse({ status: "ok", db: "ok" })).toEqual({
      status: "ok",
      db: "ok",
    });
    expect(
      HealthResponseSchema.parse({ status: "error", db: "error" }),
    ).toEqual({
      status: "error",
      db: "error",
    });
  });
});
