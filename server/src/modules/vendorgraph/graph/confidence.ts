export type VgRelationshipClass =
  | "OBSERVED_TECHNICAL"
  | "OBSERVED_DNS"
  | "REPORTED"
  | "HIRING_SIGNAL"
  | "INFERRED"
  | "CANDIDATE";

export interface ConfidenceInput {
  relationshipClass: VgRelationshipClass;
  inlineScriptOnly?: boolean;
  hasNewsCorroboration?: boolean;
  identifiedBy: "CATALOG" | "LLM" | "MANUAL";
  llmConfidence?: number;
}

export function computeRelationshipConfidence(input: ConfidenceInput): number {
  let base: number;
  switch (input.relationshipClass) {
    case "OBSERVED_TECHNICAL":
      base = input.inlineScriptOnly ? 0.7 : 0.95;
      break;
    case "OBSERVED_DNS":
      base = 0.8;
      break;
    case "REPORTED":
      base = 0.7;
      break;
    case "HIRING_SIGNAL":
      base = 0.4;
      break;
    case "INFERRED":
      base = input.hasNewsCorroboration ? 0.6 : 0.5;
      break;
    case "CANDIDATE":
      base = 0.3;
      break;
  }

  const identityFactor =
    input.identifiedBy === "LLM"
      ? Math.min(Math.max(input.llmConfidence ?? 0.5, 0), 0.9)
      : 1.0;

  return Math.round(base * identityFactor * 1000) / 1000;
}

export function buildDeterministicExplanation(params: {
  providerName: string;
  relationshipClass: VgRelationshipClass;
  evidenceCount: number;
  sampleMethod: string;
  samplePageType: string;
}): string {
  const { providerName, relationshipClass, evidenceCount, sampleMethod, samplePageType } =
    params;
  if (relationshipClass === "CANDIDATE") {
    return `${providerName} is an unverified third-party domain candidate observed ${evidenceCount} time(s) via ${sampleMethod} on ${samplePageType}.`;
  }
  return `${providerName} was observed via ${sampleMethod} on ${samplePageType} (${evidenceCount} evidence item(s), class ${relationshipClass}).`;
}
