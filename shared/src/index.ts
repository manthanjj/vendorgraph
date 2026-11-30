import { z } from "zod";

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "error"]),
  db: z.enum(["ok", "error"]),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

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

export const IntegrationsResponseSchema = z.object({
  adapters: z.array(IntegrationItemSchema),
  scrapingdogUsage: ScrapingdogUsageSchema,
});

export type IntegrationsResponse = z.infer<typeof IntegrationsResponseSchema>;
