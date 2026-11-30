export type StatusTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "accent"
  | "muted"
  | "secondary";

const DOT_BG: Record<StatusTone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-info",
  accent: "bg-accent",
  muted: "bg-text-3",
  secondary: "bg-text-2",
};

const TEXT_COLOR: Record<StatusTone, string> = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  info: "text-info",
  accent: "text-accent",
  muted: "text-text-3",
  secondary: "text-text-2",
};

export function StatusDot({
  tone = "muted",
  pulse = false,
  className = "",
}: {
  tone?: StatusTone;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span className={`relative inline-flex w-2 h-2 shrink-0 ${className}`}>
      {pulse ? (
        <span
          className={`absolute inset-0 rounded-full opacity-60 animate-ping ${DOT_BG[tone]}`}
          aria-hidden="true"
        />
      ) : null}
      <span
        className={`relative inline-flex w-2 h-2 rounded-full ${DOT_BG[tone]}`}
        aria-hidden="true"
      />
    </span>
  );
}

const EVIDENCE_MAP: Record<string, { label: string; tone: StatusTone }> = {
  OBSERVED: { label: "Observed", tone: "success" },
  OFFICIAL: { label: "Official", tone: "info" },
  CORROBORATED: { label: "Corroborated", tone: "info" },
  INFERRED: { label: "Inferred", tone: "secondary" },
  ESTIMATED: { label: "Estimated", tone: "warning" },
  FORECAST: { label: "Forecast", tone: "warning" },
  UNVERIFIED: { label: "Unverified", tone: "muted" },
  CONFLICTING: { label: "Conflicting", tone: "danger" },
};

export function EvidenceLabel({
  state,
  className = "",
}: {
  state: string;
  className?: string;
}) {
  const mapped = EVIDENCE_MAP[state.toUpperCase()] ?? {
    label: state,
    tone: "muted" as StatusTone,
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[12px] leading-4 font-medium ${TEXT_COLOR[mapped.tone]} ${className}`}
    >
      <StatusDot tone={mapped.tone} />
      <span>{mapped.label}</span>
    </span>
  );
}

/** Backwards-compatible alias for EvidenceLabel */
export function StateBadge({ state }: { state: string }) {
  return <EvidenceLabel state={state} />;
}
