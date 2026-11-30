import type { ResearchMode } from "@vendorgraph/shared";

export interface ModeLimit {
  rounds: number;
  maxCalls: number;
  credits: number;
  wallTimeMs: number;
  maxTokens: number;
  targetCalls: number;
  minCapabilities: number;
  maxReasonRecords: number;
}

export const MODE_LIMITS: Record<ResearchMode, ModeLimit> = {
  QUICK: {
    rounds: 1,
    maxCalls: 8,
    credits: 60,
    wallTimeMs: 90_000,
    maxTokens: 40_000,
    targetCalls: 5,
    minCapabilities: 3,
    maxReasonRecords: 30,
  },
  STANDARD: {
    rounds: 2,
    maxCalls: 20,
    credits: 200,
    wallTimeMs: 180_000,
    maxTokens: 120_000,
    targetCalls: 12,
    minCapabilities: 5,
    maxReasonRecords: 60,
  },
  DEEP: {
    rounds: 3,
    maxCalls: 40,
    credits: 500,
    wallTimeMs: 300_000,
    maxTokens: 250_000,
    targetCalls: 25,
    minCapabilities: 7,
    maxReasonRecords: 120,
  },
};
