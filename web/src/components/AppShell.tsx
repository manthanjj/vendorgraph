import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import {
  Building2,
  History,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Search,
  Settings,
  X,
} from "lucide-react";
import type { IntegrationsResponse } from "@vendorgraph/shared";
import { api } from "../lib/api";

const STORAGE_KEY = "vg_sidebar_collapsed";

const NAV_ITEMS = [
  { to: "/", label: "Ask", icon: Search, end: true },
  { to: "/history", label: "Research history", icon: History, end: false },
  { to: "/vendorgraph", label: "Company & Vendor", icon: Building2, end: false },
  { to: "/integrations", label: "Integrations", icon: Plug, end: false },
  { to: "/settings", label: "Settings", icon: Settings, end: false },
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
      <div className="h-11 px-3 border-b border-zinc-800 flex items-center justify-between">
        {!isRail ? (
          <span className="text-xs font-mono font-semibold tracking-wider uppercase text-zinc-100 truncate">
            VendorGraph
          </span>
        ) : (
          <span className="text-xs font-mono font-semibold text-indigo-400 mx-auto">
            VG
          </span>
        )}
        <button
          type="button"
          onClick={onNavigate ?? toggleCollapsed}
          aria-expanded={!isRail}
          aria-controls="app-sidebar"
          aria-label={isRail ? "Expand sidebar" : "Collapse sidebar"}
          title={isRail ? "Expand sidebar (Ctrl/Cmd+B)" : "Collapse sidebar (Ctrl/Cmd+B)"}
          className="hidden lg:inline-flex p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
        >
          {isRail ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>
      </div>

      <nav className="flex-1 p-2 space-y-1" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              title={isRail ? item.label : undefined}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-2.5 py-2 rounded text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-zinc-900 text-indigo-400 border border-zinc-700"
                    : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/60 border border-transparent"
                } ${isRail ? "justify-center" : ""}`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!isRail ? <span className="truncate">{item.label}</span> : null}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-zinc-800 space-y-2 text-[11px] font-mono">
        {!isRail ? (
          <div className="flex items-center justify-between text-zinc-400">
            <span>Credits</span>
            <span className="text-zinc-200">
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
            const dotColor = !adapter.enabled
              ? "bg-zinc-600"
              : adapter.lastError
                ? "bg-red-500"
                : adapter.configured
                  ? "bg-emerald-500"
                  : "bg-amber-500";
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
                className={`w-2 h-2 rounded-full ${dotColor}`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col lg:flex-row">
      {/* Mobile top bar */}
      <header className="lg:hidden h-11 px-3 border-b border-zinc-800 flex items-center justify-between bg-zinc-950">
        <button
          ref={menuBtnRef}
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation"
          aria-expanded={mobileOpen}
          aria-controls="mobile-sidebar"
          className="p-1.5 rounded text-zinc-300 hover:bg-zinc-900"
        >
          <Menu className="w-4 h-4" />
        </button>
        <span className="text-xs font-mono font-semibold uppercase tracking-wider">
          VendorGraph
        </span>
        <div className="w-7" />
      </header>

      {/* Desktop collapsible sidebar */}
      <motion.aside
        id="app-sidebar"
        initial={false}
        animate={{ width: collapsed ? 64 : 240 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: "easeOut" }}
        className="hidden lg:block shrink-0 border-r border-zinc-800 bg-zinc-950 overflow-hidden"
      >
        {renderNavContent(collapsed)}
      </motion.aside>

      {/* Mobile overlay drawer */}
      {mobileOpen ? (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-sidebar"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="relative z-10 w-60 max-w-[80vw] bg-zinc-950 border-r border-zinc-800 h-full flex flex-col"
          >
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute top-2.5 right-2.5 p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
            >
              <X className="w-4 h-4" />
            </button>
            {renderNavContent(false, () => setMobileOpen(false))}
          </div>
        </div>
      ) : null}

      <main className="flex-1 min-w-0 p-4 lg:p-6">{children}</main>
    </div>
  );
}
