import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className = "",
}: PageHeaderProps) {
  return (
    <header
      className={`flex flex-col sm:flex-row sm:items-end justify-between gap-4 ${className}`}
    >
      <div className="min-w-0">
        {eyebrow ? (
          <div className="text-[11px] leading-4 font-medium uppercase tracking-[0.06em] text-text-3 mb-1">
            {eyebrow}
          </div>
        ) : null}
        <h1 className="text-[24px] leading-8 font-semibold text-text tracking-[-0.01em]">
          {title}
        </h1>
        {description ? (
          <p className="text-[15px] leading-6 text-text-2 mt-1 max-w-[68ch]">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex items-center gap-2 shrink-0">{actions}</div>
      ) : null}
    </header>
  );
}

export interface SectionProps {
  title: string;
  description?: string;
  divider?: boolean;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Section({
  title,
  description,
  divider = false,
  actions,
  children,
  className = "",
}: SectionProps) {
  return (
    <section
      className={`mt-12 ${divider ? "pt-12 border-t border-border" : ""} ${className}`}
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2 className="text-[18px] leading-7 font-semibold text-text">
            {title}
          </h2>
          {description ? (
            <p className="text-[13px] leading-5 text-text-2 mt-0.5 max-w-[68ch]">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function List({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`divide-y divide-border border-y border-border ${className}`}>
      {children}
    </div>
  );
}

export interface RowProps {
  children: ReactNode;
  to?: string;
  onClick?: () => void;
  trailing?: ReactNode;
  className?: string;
}

export function Row({
  children,
  to,
  onClick,
  trailing,
  className = "",
}: RowProps) {
  const interactive = Boolean(to || onClick);
  const content = (
    <>
      <div className="min-w-0 flex-1">{children}</div>
      <div className="flex items-center gap-3 shrink-0">
        {trailing}
        {interactive ? (
          <ChevronRight
            className="w-4 h-4 text-text-3"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        ) : null}
      </div>
    </>
  );

  const base = `w-full min-h-11 py-3 px-2 flex items-center justify-between gap-4 text-left transition-colors duration-120 ${
    interactive ? "hover:bg-surface-2 cursor-pointer" : ""
  } ${className}`;

  if (to) {
    return (
      <Link to={to} className={base}>
        {content}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={base}>
        {content}
      </button>
    );
  }
  return <div className={base}>{content}</div>;
}
