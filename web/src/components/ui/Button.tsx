import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Tooltip } from "./Overlay";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-accent-fg border border-transparent hover:bg-accent-hover",
  secondary:
    "bg-surface text-text border border-border hover:bg-surface-2 hover:border-border-strong",
  ghost:
    "bg-transparent text-text-2 border border-transparent hover:bg-surface-2 hover:text-text",
  danger:
    "bg-transparent text-danger border border-transparent hover:bg-surface-2",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px] leading-5 gap-1.5",
  md: "h-10 px-4 text-[15px] leading-6 gap-2",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  children,
  className = "",
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center font-medium rounded-md transition-[background-color,border-color,color,opacity,transform] duration-120 ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer whitespace-nowrap select-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
    >
      {loading ? (
        <span className="inline-flex items-center justify-center w-4 h-4 shrink-0">
          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
        </span>
      ) : icon ? (
        <span className="inline-flex items-center justify-center w-4 h-4 shrink-0">
          {icon}
        </span>
      ) : null}
      {children}
    </button>
  );
}

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children"> {
  "aria-label": string;
  tooltip?: string;
  size?: "sm" | "md";
  variant?: ButtonVariant;
  icon: ReactNode;
}

export function IconButton({
  "aria-label": ariaLabel,
  tooltip,
  size = "md",
  variant = "ghost",
  icon,
  className = "",
  type = "button",
  ...props
}: IconButtonProps) {
  const dim = size === "sm" ? "w-9 h-9" : "w-10 h-10";
  const btn = (
    <button
      {...props}
      type={type}
      aria-label={ariaLabel}
      className={`inline-flex items-center justify-center rounded-md transition-[background-color,border-color,color,opacity,transform] duration-120 ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer shrink-0 ${VARIANT_CLASSES[variant]} ${dim} ${className}`}
    >
      <span className="inline-flex items-center justify-center w-4 h-4">
        {icon}
      </span>
    </button>
  );

  return <Tooltip content={tooltip ?? ariaLabel}>{btn}</Tooltip>;
}
