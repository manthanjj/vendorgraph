import { z } from "zod";

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "error"]),
  db: z.enum(["ok", "error"]),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const ApiErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

export const ResearchModeSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
  z.enum(["QUICK", "STANDARD", "DEEP"]),
);
export type ResearchMode = z.infer<typeof ResearchModeSchema>;

export const CreateResearchRequestSchema = z.object({
  question: z.string().trim().min(3).max(2000),
  mode: ResearchModeSchema.optional(),
  location: z.string().trim().min(1).max(200).optional(),
  playbookHint: z.string().trim().min(1).max(100).optional(),
  freshData: z.boolean().optional(),
});
export type CreateResearchRequest = z.infer<typeof CreateResearchRequestSchema>;

export const CreateResearchResponseSchema = z.object({
  id: z.string(),
});
export type CreateResearchResponse = z.infer<typeof CreateResearchResponseSchema>;

export const FollowupResearchRequestSchema = z.object({
  question: z.string().trim().min(3).max(2000),
});
export type FollowupResearchRequest = z.infer<typeof FollowupResearchRequestSchema>;

export const ResearchEventTypeSchema = z.enum([
  "understand",
  "plan",
  "task",
  "api",
  "claim",
  "gap",
  "report",
  "done",
]);
export type ResearchEventType = z.infer<typeof ResearchEventTypeSchema>;

export const SmokeRequestSchema = z.object({
  confirm: z.boolean().optional(),
});
export type SmokeRequest = z.infer<typeof SmokeRequestSchema>;

export const IntegrationItemSchema = z.object({
  name: z.string(),
  enabled: z.boolean(),
  configured: z.boolean(),
  creditsPerCall: z.union([z.number().int().nonnegative(), z.string()]),
  lastError: z
    .object({
      code: z.string(),
      message: z.string(),
      at: z.string(),
    })
    .nullable(),
});

export type IntegrationItem = z.infer<typeof IntegrationItemSchema>;

export const ScrapingdogUsageSchema = z.object({
  available: z.boolean(),
  raw: z.record(z.unknown()).optional(),
  error: z.string().optional(),
});

export type ScrapingdogUsage = z.infer<typeof ScrapingdogUsageSchema>;

export const EndpointMaturitySchema = z.enum([
  "DISCOVERED",
  "DOCUMENTED",
  "IMPLEMENTED",
  "TESTED",
  "LIVE_VERIFIED",
  "PRODUCTION_READY",
]);

export const ProviderReportedReliabilitySchema = z
  .object({
    successRate30d: z.number().nullable(),
    lastHourSuccess: z.number().nullable(),
    avgLatencyMs: z.number().int().nullable(),
    readAt: z.string(),
    sourceUrl: z.string(),
    note: z.string().optional(),
  })
  .nullable();

export const MeasuredReliabilitySchema = z.object({
  totalCalls: z.number().int().nonnegative(),
  successRate24h: z.number().nullable(),
  successRateAllTime: z.number().nullable(),
  avgLatencyMs: z.number().nullable(),
  p95LatencyMs: z.number().nullable(),
  errorCounts: z.record(z.number().int().nonnegative()),
  notEnoughData: z.boolean(),
});

export const RegistryEndpointDetailSchema = z.object({
  id: z.string(),
  name: z.string(),
  provider: z.string(),
  category: z.string(),
  capabilities: z.array(z.string()),
  description: z.string(),
  docsUrl: z.string(),
  statusUrl: z.string().optional(),
  estimatedCredits: z.number().int().nonnegative(),
  inScope: z.boolean(),
  usedByPlaybooks: z.array(z.string()),
  maturity: EndpointMaturitySchema,
  state: z.object({
    enabled: z.boolean(),
    lastSuccessAt: z.string().nullable(),
    lastFailureAt: z.string().nullable(),
    lastSmokeAt: z.string().nullable(),
    reviewedBy: z.string().nullable(),
    notes: z.string().nullable(),
  }),
  reportedByProvider: ProviderReportedReliabilitySchema,
  measuredByUs: MeasuredReliabilitySchema,
  breakerState: z.enum(["CLOSED", "OPEN", "HALF_OPEN"]),
});

export type RegistryEndpointDetail = z.infer<
  typeof RegistryEndpointDetailSchema
>;

export const IntegrationsResponseSchema = z.object({
  adapters: z.array(IntegrationItemSchema),
  scrapingdogUsage: ScrapingdogUsageSchema,
  endpoints: z.array(RegistryEndpointDetailSchema).optional(),
  maturityCounts: z.record(z.number().int().nonnegative()).optional(),
});

export type IntegrationsResponse = z.infer<typeof IntegrationsResponseSchema>;

export const CreateInvestigationRequestSchema = z.object({
  target: z.string().trim().min(1).max(500),
  budgetCredits: z.number().int().min(1).max(2000).optional(),
  includeHistory: z.boolean().optional(),
});
export type CreateInvestigationRequest = z.infer<
  typeof CreateInvestigationRequestSchema
>;

export const CreateInvestigationResponseSchema = z.object({
  id: z.string(),
});
export type CreateInvestigationResponse = z.infer<
  typeof CreateInvestigationResponseSchema
>;
