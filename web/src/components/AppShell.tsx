import type { IntegrationsResponse } from "@vendorgraph/shared";
import {
  Building2,
  GitFork,
  History,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Search,
  Settings,
  X,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { IconButton, StatusDot, ThemeToggle, Tooltip } from "./ui";

const STORAGE_KEY = "vg_sidebar_collapsed";

const NAV_GROUPS = [
  {
    label: "Workspace",
    items: [
      { to: "/", label: "Ask", icon: Search, end: true },
      { to: "/history", label: "Research history", icon: History, end: false },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { to: "/vendorgraph", label: "Company & Vendor", icon: Building2, end: true },
      { to: "/vendorgraph/graph", label: "Supply Chain Graph", icon: GitFork, end: false },
    ],
  },
  {
    label: "Developer",
    items: [{ to: "/integrations", label: "Integrations", icon: Plug, end: false }],
  },
  {
    label: "Preferences",
    items: [{ to: "/settings", label: "Settings", icon: Settings, end: false }],
  },
] as const;

function readCollapsedPreference(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function writeCollapsedPreference(val: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(val));
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsedPreference);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [integrations, setIntegrations] = useState<IntegrationsResponse | null>(
    null,
  );
  const prefersReducedMotion = useReducedMotion();
  const location = useLocation();
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      writeCollapsedPreference(next);
      return next;
    });
  };

  // Ctrl/Cmd+B shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleCollapsed();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Mobile drawer focus trap, Esc handling, and focus return
  useEffect(() => {
    if (!mobileOpen) return;
    const drawer = drawerRef.current;
    const prevFocus = menuBtnRef.current;
    const focusables = drawer?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    focusables?.[0]?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setMobileOpen(false);
        return;
      }
      if (e.key === "Tab" && focusables && focusables.length > 0) {
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prevFocus?.focus();
    };
  }, [mobileOpen]);

  // Fetch adapter status dots for sidebar footer
  useEffect(() => {
    let active = true;
    api
      .getIntegrations()
      .then((res) => {
        if (active) setIntegrations(res);
      })
      .catch(() => {
        // Sidebar footer handles null cleanly
      });
    return () => {
      active = false;
    };
  }, []);

  const renderNavContent = (isRail: boolean, onNavigate?: () => void) => (
    <div className="flex flex-col h-full">
      <div className="h-14 px-4 flex items-center justify-between">
        {!isRail ? (
          <span className="text-[15px] leading-6 font-semibold text-text truncate">
            VendorGraph
          </span>
        ) : (
          <span className="text-[15px] leading-6 font-semibold text-accent mx-auto">
            VG
          </span>
        )}
      </div>

      <nav className="flex-1 px-2 py-2 space-y-5 overflow-y-auto" aria-label="Primary">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            {!isRail ? (
              <div className="px-3 text-[11px] leading-4 font-medium uppercase tracking-[0.06em] text-text-3">
                {group.label}
              </div>
            ) : null}
            {group.items.map((item) => {
              const Icon = item.icon;
              const link = (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `relative flex items-center gap-3 min-h-10 px-3 py-2 rounded-md text-[13px] leading-5 font-medium transition-colors duration-120 ${
                      isActive
                        ? "bg-surface-2 text-text"
                        : "text-text-2 hover:text-text hover:bg-surface-2"
                    } ${isRail ? "justify-center px-0 w-11 mx-auto" : ""}`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive ? (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-0.5 bg-accent rounded-full"
                        />
                      ) : null}
                      <Icon
                        className={`w-[18px] h-[18px] shrink-0 ${
                          isActive ? "text-accent" : "text-current"
                        }`}
                        strokeWidth={1.75}
                      />
                      {!isRail ? <span className="truncate">{item.label}</span> : null}
                    </>
                  )}
                </NavLink>
              );

              return isRail ? (
                <Tooltip key={item.to} content={item.label}>
                  {link}
                </Tooltip>
              ) : (
                link
              );
            })}
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-border space-y-3">
        {!isRail ? (
          <div className="flex items-center justify-between text-[12px] leading-4 text-text-3">
            <span>Credits</span>
            <span className="font-mono text-text-2 tabular-nums">
              {integrations?.scrapingdogUsage.available &&
              integrations.scrapingdogUsage.raw
                ? String(
                    integrations.scrapingdogUsage.raw.requestUsed ??
                      integrations.scrapingdogUsage.raw.credits_used ??
                      "active",
                  )
                : "unconfigured"}
            </span>
          </div>
        ) : null}

        <div
          className={`flex flex-wrap gap-1.5 ${isRail ? "justify-center" : ""}`}
          aria-label="Adapter status"
        >
          {(integrations?.adapters ?? []).map((adapter) => {
            const tone = !adapter.enabled
              ? "muted"
              : adapter.lastError
                ? "danger"
                : adapter.configured
                  ? "success"
                  : "warning";
            return (
              <span
                key={adapter.name}
                title={`${adapter.name}: ${
                  !adapter.enabled
                    ? "disabled"
                    : adapter.configured
                      ? "configured"
                      : "unconfigured"
                }`}
                className="inline-flex"
              >
                <StatusDot tone={tone} />
              </span>
            );
          })}
        </div>

        <ThemeToggle compact={isRail} />

        {!onNavigate ? (
          <div className={`hidden md:flex ${isRail ? "justify-center" : "justify-end"}`}>
            <IconButton
              size="sm"
              variant="ghost"
              onClick={toggleCollapsed}
              aria-expanded={!isRail}
              aria-controls="app-sidebar"
              aria-label={isRail ? "Expand sidebar" : "Collapse sidebar"}
              tooltip={isRail ? "Expand sidebar (⌘B)" : "Collapse sidebar (⌘B)"}
              icon={
                isRail ? (
                  <PanelLeftOpen className="w-4 h-4" strokeWidth={1.75} />
                ) : (
                  <PanelLeftClose className="w-4 h-4" strokeWidth={1.75} />
                )
              }
            />
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg text-text flex flex-col md:flex-row">
      {/* Mobile top bar */}
      <header className="md:hidden h-14 px-4 border-b border-border flex items-center justify-between bg-bg">
        <IconButton
          variant="ghost"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation"
          aria-expanded={mobileOpen}
          aria-controls="mobile-sidebar"
          icon={<Menu className="w-4 h-4" strokeWidth={1.75} />}
        />
        <span className="text-[15px] leading-6 font-semibold text-text">
          VendorGraph
        </span>
        <div className="w-10" />
      </header>

      {/* Desktop collapsible sidebar */}
      <motion.aside
        id="app-sidebar"
        initial={false}
        animate={{ width: collapsed ? 64 : 240 }}
        transition={{
          duration: prefersReducedMotion ? 0 : 0.2,
          ease: [0.2, 0, 0, 1],
        }}
        className="hidden md:block shrink-0 border-r border-border bg-bg overflow-hidden"
      >
        {renderNavContent(collapsed)}
      </motion.aside>

      {/* Mobile overlay drawer */}
      {mobileOpen ? (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-bg/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-sidebar"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="relative z-10 w-60 max-w-[80vw] bg-surface border-r border-border shadow-float h-full flex flex-col"
          >
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute top-3 right-3 w-10 h-10 inline-flex items-center justify-center rounded-md text-text-2 hover:text-text hover:bg-surface-2 cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
            {renderNavContent(false, () => setMobileOpen(false))}
          </div>
        </div>
      ) : null}

      <main className="flex-1 min-w-0 p-4 md:p-8">{children}</main>
    </div>
  );
}
