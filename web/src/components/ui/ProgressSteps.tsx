import { Check } from "lucide-react";
import { StatusDot } from "./Status";

export type ProgressStepState =
  | "done"
  | "current"
  | "upcoming"
  | "failed"
  | "skipped";

export interface ProgressStepItem {
  id: string;
  label: string;
  state: ProgressStepState;
}

export const RESEARCH_STEPS: Array<{ id: string; label: string }> = [
  { id: "understand", label: "Understand" },
  { id: "plan", label: "Plan" },
  { id: "budget", label: "Budget" },
  { id: "collect", label: "Collect" },
  { id: "verify", label: "Verify" },
  { id: "report", label: "Report" },
];

export function ProgressSteps({
  steps,
  className = "",
}: {
  steps: readonly ProgressStepItem[];
  className?: string;
}) {
  return (
    <ol
      aria-label="Research progress"
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${className}`}
    >
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        return (
          <li key={step.id} className="inline-flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5">
              {step.state === "done" ? (
                <Check
                  className="w-4 h-4 text-success shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : step.state === "current" ? (
                <StatusDot tone="accent" pulse />
              ) : step.state === "failed" ? (
                <StatusDot tone="danger" />
              ) : (
                <StatusDot tone="muted" />
              )}
              <span
                className={`text-[13px] leading-5 ${
                  step.state === "current"
                    ? "font-semibold text-accent"
                    : step.state === "done"
                      ? "font-medium text-text"
                      : step.state === "failed"
                        ? "font-medium text-danger"
                        : "text-text-3"
                }`}
              >
                {step.label}
              </span>
            </span>
            {!isLast ? (
              <span className="text-text-3 text-[12px]" aria-hidden="true">
                →
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
