import { AlertCircle, CheckCircle2, Info, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";

export type AlertTone = "danger" | "warning" | "info" | "success";

const ALERT_TONE_CLASS: Record<AlertTone, string> = {
  danger: "text-danger",
  warning: "text-warning",
  info: "text-info",
  success: "text-success",
};

export function InlineAlert({
  tone = "danger",
  message,
  code,
  onRetry,
  action,
  className = "",
}: {
  tone?: AlertTone;
  message: string;
  code?: string;
  onRetry?: () => void;
  action?: ReactNode;
  className?: string;
}) {
  const Icon =
    tone === "success"
      ? CheckCircle2
      : tone === "info"
        ? Info
        : AlertCircle;

  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={`flex flex-wrap items-center justify-between gap-3 py-2 ${className}`}
    >
      <div className="flex items-start gap-2 min-w-0">
        <Icon
          className={`w-4 h-4 shrink-0 mt-0.5 ${ALERT_TONE_CLASS[tone]}`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <p className={`text-[13px] leading-5 ${ALERT_TONE_CLASS[tone]}`}>
          <span>{message}</span>
          {code ? (
            <span className="font-mono text-[12px] text-text-3 ml-2">
              {code}
            </span>
          ) : null}
        </p>
      </div>
      {action ? (
        <div className="shrink-0">{action}</div>
      ) : onRetry ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={onRetry}
          icon={<RefreshCw className="w-4 h-4" strokeWidth={1.75} />}
        >
          Retry
        </Button>
      ) : null}
    </div>
  );
}

/** Backwards-compatible alias for InlineAlert */
export function ErrorBanner({
  code,
  message,
  onRetry,
}: {
  code?: string;
  message: string;
  onRetry?: () => void;
}) {
  return <InlineAlert tone="danger" code={code} message={message} onRetry={onRetry} />;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = "",
}: {
  icon?: ReactNode;
  title?: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`py-8 flex flex-col items-start gap-2 ${className}`}>
      {icon ? (
        <span className="text-text-3 inline-flex items-center justify-center w-5 h-5">
          {icon}
        </span>
      ) : null}
      {title ? (
        <div className="text-[15px] leading-6 font-medium text-text">
          {title}
        </div>
      ) : null}
      <p className="text-[13px] leading-5 text-text-2 max-w-[68ch]">
        {description}
      </p>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return (
    <div
      className={`vg-skeleton bg-surface-2 rounded-md ${className}`}
      aria-hidden="true"
    />
  );
}
