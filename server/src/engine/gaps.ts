import type { CollectGap } from "./collect.js";

export interface GapAssessment {
  shouldContinue: boolean;
  stopReason: string;
  openGaps: string[];
}

export function assessGaps(params: {
  round: number;
  maxRounds: number;
  callsMade: number;
  maxCalls: number;
  budgetRemaining: number;
  elapsedMs: number;
  wallTimeMs: number;
  tokensUsed: number;
  maxTokens: number;
  collectGaps: CollectGap[];
  unknowns: string[];
  roundsWithoutNewClaims: number;
}): GapAssessment {
  const openGaps = [
    ...params.collectGaps.map((g) => `${g.registryId}: ${g.reason}`),
    ...params.unknowns,
  ];

  if (params.elapsedMs >= params.wallTimeMs) {
    return {
      shouldContinue: false,
      stopReason: "TIME_LIMIT",
      openGaps,
    };
  }

  if (params.tokensUsed >= params.maxTokens) {
    return {
      shouldContinue: false,
      stopReason: "TOKEN_LIMIT",
      openGaps,
    };
  }

  if (params.budgetRemaining <= 0) {
    return {
      shouldContinue: false,
      stopReason: "CREDIT_LIMIT",
      openGaps,
    };
  }

  if (params.callsMade >= params.maxCalls) {
    return {
      shouldContinue: false,
      stopReason: "CALL_LIMIT",
      openGaps,
    };
  }

  if (params.roundsWithoutNewClaims >= 2) {
    return {
      shouldContinue: false,
      stopReason: "NO_NEW_CLAIMS",
      openGaps,
    };
  }

  if (openGaps.length === 0) {
    return {
      shouldContinue: false,
      stopReason: "NO_GAPS",
      openGaps,
    };
  }

  if (params.round >= params.maxRounds) {
    return {
      shouldContinue: false,
      stopReason: "ROUND_LIMIT",
      openGaps,
    };
  }

  return {
    shouldContinue: true,
    stopReason: "GAPS_REMAIN",
    openGaps,
  };
}
