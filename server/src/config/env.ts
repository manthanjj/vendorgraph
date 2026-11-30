import "dotenv/config";
import { z } from "zod";

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0" || normalized === "") {
      return false;
    }
  }
  return value;
}, z.boolean());

const optionalNonEmpty = z.preprocess((value) => {
  if (typeof value === "string" && value.trim() === "") return undefined;
  return value;
}, z.string().min(1).optional());

const RawEnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  DATABASE_URL: optionalNonEmpty,
  DIRECT_URL: optionalNonEmpty,
  SCRAPINGDOG_API_KEY: optionalNonEmpty,
  LLM_PROVIDER: z.enum(["gemini", "openai"]).default("gemini"),
  GEMINI_API_KEY: optionalNonEmpty,
  LLM_BASE_URL: z
    .string()
    .url()
    .default("https://generativelanguage.googleapis.com/v1beta/openai/"),
  OPENAI_API_KEY: optionalNonEmpty,
  OPENAI_MODEL_CLASSIFY: optionalNonEmpty,
  OPENAI_MODEL_EXPLAIN: optionalNonEmpty,
  LLM_MODEL_PLAN: optionalNonEmpty,
  LLM_MODEL_EXTRACT: optionalNonEmpty,
  LLM_MODEL_REPORT: optionalNonEmpty,
  DEFAULT_BUDGET_CREDITS: z.coerce.number().int().positive().default(150),
  DEFAULT_MODE: z.enum(["quick", "standard", "deep"]).default("standard"),
  SCRAPINGDOG_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(3),
  ENABLE_GOOGLE_JOBS: booleanFromEnv.default(false),
  ENABLE_COMPANY_PROFILE: booleanFromEnv.default(false),
  ARTIFACT_DIR: z.string().min(1).default("./data/artifacts"),
  RAW_DIR: z.string().min(1).default("./data/raw"),
  EODHD_API_KEY: optionalNonEmpty,
  OPENALEX_API_KEY: optionalNonEmpty,
  SEMANTIC_SCHOLAR_API_KEY: optionalNonEmpty,
  NOMINATIM_USER_AGENT: optionalNonEmpty,
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
});

export const EnvSchema = RawEnvSchema.superRefine((data, ctx) => {
  if (data.LLM_PROVIDER === "gemini" && !data.GEMINI_API_KEY) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["GEMINI_API_KEY"],
      message: "GEMINI_API_KEY is required when LLM_PROVIDER=gemini",
    });
  }
  if (data.LLM_PROVIDER === "openai" && !data.OPENAI_API_KEY) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["OPENAI_API_KEY"],
      message: "OPENAI_API_KEY is required when LLM_PROVIDER=openai",
    });
  }
}).transform((data) => {
  const defaultPlan =
    data.LLM_PROVIDER === "openai"
      ? (data.OPENAI_MODEL_EXPLAIN ?? "gpt-6.2-sol")
      : "gemini-3.6-flash";
  const defaultExtract =
    data.LLM_PROVIDER === "openai"
      ? (data.OPENAI_MODEL_CLASSIFY ?? "gpt-6-luna")
      : "gemini-3.5-flash-lite";
  const defaultReport =
    data.LLM_PROVIDER === "openai"
      ? (data.OPENAI_MODEL_EXPLAIN ?? "gpt-6.2-sol")
      : "gemini-3.6-flash";

  return {
    ...data,
    OPENAI_MODEL_CLASSIFY: data.OPENAI_MODEL_CLASSIFY ?? defaultExtract,
    OPENAI_MODEL_EXPLAIN: data.OPENAI_MODEL_EXPLAIN ?? defaultPlan,
    LLM_MODEL_PLAN: data.LLM_MODEL_PLAN ?? defaultPlan,
    LLM_MODEL_EXTRACT: data.LLM_MODEL_EXTRACT ?? defaultExtract,
    LLM_MODEL_REPORT: data.LLM_MODEL_REPORT ?? defaultReport,
  };
});

export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv): Env {
  const result = EnvSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}

export function loadEnv(): Env {
  try {
    return parseEnv(process.env);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(message);
    process.exit(1);
  }
}
