import type { ButtonHTMLAttributes, ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  const base =
    "inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
  const styles: Record<string, string> = {
    primary:
      "bg-indigo-600 border-indigo-500 text-white hover:bg-indigo-500",
    secondary:
      "bg-zinc-900 border-zinc-700 text-zinc-200 hover:bg-zinc-800",
    ghost:
      "bg-transparent border-transparent text-zinc-300 hover:bg-zinc-900",
    danger:
      "bg-red-950/60 border-red-800 text-red-200 hover:bg-red-900/60",
  };
  return (
    <button
      {...props}
      className={`${base} ${styles[variant]} ${className}`}
    />
  );
}

const CLAIM_STYLE: Record<string, string> = {
  OBSERVED: "border-emerald-700 bg-emerald-950/50 text-emerald-300",
  OFFICIAL: "border-sky-700 bg-sky-950/50 text-sky-300",
  CORROBORATED: "border-indigo-700 bg-indigo-950/50 text-indigo-300",
  INFERRED: "border-amber-700 bg-amber-950/50 text-amber-300",
  ESTIMATED: "border-amber-700 bg-amber-950/40 text-amber-200",
  FORECAST: "border-purple-700 bg-purple-950/50 text-purple-300",
  UNVERIFIED: "border-zinc-700 bg-zinc-900 text-zinc-300",
  CONFLICTING: "border-red-700 bg-red-950/50 text-red-300",
};

export function StateBadge({ state }: { state: string }) {
  const cls =
    CLAIM_STYLE[state] ?? "border-zinc-700 bg-zinc-900 text-zinc-300";
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider border rounded ${cls}`}
    >
      {state}
    </span>
  );
}

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse bg-zinc-800/80 rounded ${className}`}
      aria-hidden="true"
    />
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-zinc-800 bg-zinc-900/30 rounded p-6 text-center">
      <div className="text-sm font-medium text-zinc-200">{title}</div>
      <p className="text-xs text-zinc-400 mt-1 max-w-md mx-auto">
        {description}
      </p>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({
  code,
  message,
  onRetry,
}: {
  code?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="border border-red-800/80 bg-red-950/30 rounded p-3 flex items-start justify-between gap-3"
    >
      <div className="flex items-start gap-2 text-xs text-red-200">
        <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
        <div>
          {code ? (
            <span className="font-mono text-red-300 mr-2">[{code}]</span>
          ) : null}
          <span>{message}</span>
        </div>
      </div>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          <RefreshCw className="w-3 h-3" />
          Retry
        </Button>
      ) : null}
    </div>
  );
}
