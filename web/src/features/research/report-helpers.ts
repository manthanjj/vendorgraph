export interface SessionBanner {
  tone: "success" | "warning" | "info" | "danger";
  message: string;
}

const LIMIT_MESSAGES: Record<string, string> = {
  CREDIT_LIMIT: "Stopped early: credit limit reached.",
  CALL_LIMIT: "Stopped early: API call limit reached.",
  TIME_LIMIT: "Stopped early: time limit reached.",
  ROUND_LIMIT: "Stopped early: maximum research rounds reached.",
  TOKEN_LIMIT: "Stopped early: model token limit reached.",
};

export function formatDuration(totalMs: number | null | undefined): string {
  if (
    totalMs === null ||
    totalMs === undefined ||
    !Number.isFinite(totalMs) ||
    totalMs <= 0
  ) {
    return "";
  }
  const totalSec = Math.max(1, Math.round(totalMs / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function getSessionBanner(
  stopReason: string | null | undefined,
  hasOpenGapsOrOpts:
    | boolean
    | { skippedTasks?: string[]; totalMs?: number | null } = false,
): SessionBanner | null {
  if (!stopReason) return null;

  if (typeof hasOpenGapsOrOpts === "object" && hasOpenGapsOrOpts !== null) {
    const skipped = hasOpenGapsOrOpts.skippedTasks ?? [];
    if (skipped.length > 0) {
      return {
        tone: "warning",
        message: `Stopped early: ${skipped.length} planned task${skipped.length === 1 ? "" : "s"} skipped (${skipped.join(", ")}).`,
      };
    }
    const dur = formatDuration(hasOpenGapsOrOpts.totalMs);
    return {
      tone: "success",
      message: dur ? `Research complete in ${dur}` : "Research complete",
    };
  }

  const hasOpenGaps = hasOpenGapsOrOpts;

  if (stopReason === "NO_GAPS") {
    return {
      tone: "success",
      message: "Research complete",
    };
  }

  if (stopReason in LIMIT_MESSAGES) {
    if (hasOpenGaps) {
      return {
        tone: "warning",
        message: LIMIT_MESSAGES[stopReason]!,
      };
    }
    return {
      tone: "success",
      message: "Research complete",
    };
  }

  if (stopReason === "NO_NEW_CLAIMS") {
    return {
      tone: "info",
      message: "Research finished: no new verified claims in consecutive rounds.",
    };
  }

  return {
    tone: "warning",
    message: `Research ended: ${stopReason}`,
  };
}

export function getEmptySectionNote(key: string, mode: string): string | null {
  switch (key) {
    case "scenarios":
      return mode === "QUICK"
        ? "No forecast: trend data wasn't collected in Quick mode."
        : "No forecast scenarios were generated from the collected records.";
    case "conflicts":
      return "No conflicting values detected across collected records.";
    case "comparisonTable":
      return null;
    case "localLandscape":
      return null;
    case "unknowns":
      return "No unanswered questions flagged.";
    case "risks":
      return "No specific risks were surfaced in the collected records.";
    case "opportunities":
      return "No distinct opportunities were surfaced in the collected records.";
    default:
      return null;
  }
}
