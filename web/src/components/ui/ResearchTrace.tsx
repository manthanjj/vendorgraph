import { Check, X } from "lucide-react";
import { StatusDot } from "./Status";

export type TraceStageState = "done" | "running" | "pending" | "failed";

export interface ResearchTraceStep {
  id: string;
  label: string;
  state: TraceStageState;
}

export const RESEARCH_TRACE_STAGES: Array<{ id: string; label: string }> = [
  { id: "question", label: "QUESTION" },
  { id: "plan", label: "PLAN" },
  { id: "discover", label: "DISCOVER" },
  { id: "collect", label: "COLLECT" },
  { id: "verify", label: "VERIFY" },
  { id: "synthesize", label: "SYNTHESIZE" },
  { id: "report", label: "REPORT" },
];

export function ResearchTrace({
  steps,
  className = "",
}: {
  steps: readonly ResearchTraceStep[];
  className?: string;
}) {
  return (
    <nav aria-label="Research Trace" className={className}>
      <ol className="flex flex-col md:flex-row md:items-center gap-2 md:gap-0">
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1;
          const num = String(idx + 1).padStart(2, "0");
          const isDone = step.state === "done";
          const isRunning = step.state === "running";
          const isFailed = step.state === "failed";

          return (
            <li
              key={step.id}
              className="flex md:flex-1 items-center gap-2 min-w-0"
            >
              <div className="inline-flex items-center gap-2 shrink-0">
                <span
                  className={`w-6 h-6 rounded-full inline-flex items-center justify-center font-mono text-[11px] tabular-nums border transition-colors duration-150 ${
                    isDone
                      ? "border-success text-success bg-surface"
                      : isRunning
                        ? "border-accent bg-accent-soft text-accent font-semibold"
                        : isFailed
                          ? "border-danger text-danger bg-surface"
                          : "border-border text-text-3 bg-surface"
                  }`}
                >
                  {isDone ? (
                    <Check className="w-3.5 h-3.5" strokeWidth={2} />
                  ) : isFailed ? (
                    <X className="w-3.5 h-3.5" strokeWidth={2} />
                  ) : (
                    num
                  )}
                </span>

                <div className="flex items-center gap-1.5">
                  {isRunning ? <StatusDot tone="accent" pulse /> : null}
                  <span
                    className={`text-[11px] leading-4 font-mono tracking-[0.06em] ${
                      isRunning
                        ? "text-accent font-semibold"
                        : isDone
                          ? "text-text"
                          : isFailed
                            ? "text-danger font-medium"
                            : "text-text-3"
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
              </div>

              {!isLast ? (
                <div
                  aria-hidden="true"
                  className={`hidden md:block flex-1 h-px mx-2 transition-colors duration-150 ${
                    isDone ? "bg-success/50" : "bg-border"
                  }`}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
