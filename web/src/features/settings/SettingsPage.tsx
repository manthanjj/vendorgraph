import type { IntegrationsResponse } from "@vendorgraph/shared";
import { RotateCcw, Settings } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  InlineAlert,
  PageHeader,
  Section,
  SegmentedControl,
  Skeleton,
  StatusDot,
  ThemeToggle,
} from "../../components/ui";
import { api, ApiClientError } from "../../lib/api";
import {
  getDesignSystemPrefs,
  resetDesignSystemPrefs,
  setDesignSystemPrefs,
  type AccentPreset,
  type DensityPreset,
  type DesignSystemPrefs,
  type RadiusPreset,
  type TypeScalePreset,
} from "../../lib/theme";

export function SettingsPage() {
  const [data, setData] = useState<IntegrationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );
  const [prefs, setPrefs] = useState<DesignSystemPrefs>(() =>
    getDesignSystemPrefs(),
  );

  const updatePref = <K extends keyof DesignSystemPrefs>(
    key: K,
    val: DesignSystemPrefs[K],
  ) => {
    const next = { ...prefs, [key]: val };
    setPrefs(next);
    setDesignSystemPrefs(next);
  };

  const handleReset = () => {
    setPrefs(resetDesignSystemPrefs());
  };

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    api
      .getIntegrations()
      .then(setData)
      .catch((err) =>
        setError({
          code: err instanceof ApiClientError ? err.code : undefined,
          message:
            err instanceof Error
              ? err.message
              : "Couldn't load settings. Check the server is running.",
        }),
      )
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="max-w-[960px] mx-auto">
      <PageHeader
        eyebrow="Preferences"
        title="Settings"
        description="Design system tokens, appearance, and configured runtime adapters. API keys never leave the server."
      />

      <Section
        title="Design System Playground"
        description="Adjust tokens live across the interface. Preferences are saved locally."
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={handleReset}
            icon={<RotateCcw className="w-4 h-4" strokeWidth={1.75} />}
          >
            Reset
          </Button>
        }
      >
        <div className="divide-y divide-border border-y border-border">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
            <div>
              <div className="text-[15px] leading-6 font-medium text-text">
                Appearance
              </div>
              <div className="text-[13px] leading-5 text-text-2">
                Light, dark, or match your system preference.
              </div>
            </div>
            <div className="w-full sm:w-64">
              <ThemeToggle />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
            <div>
              <div className="text-[15px] leading-6 font-medium text-text">
                Accent preset
              </div>
              <div className="text-[13px] leading-5 text-text-2">
                Primary highlight for actions, active navigation, and focus rings.
              </div>
            </div>
            <SegmentedControl<AccentPreset>
              aria-label="Accent preset"
              value={prefs.accent}
              onChange={(v) => updatePref("accent", v)}
              options={[
                { value: "cobalt", label: "Cobalt" },
                { value: "emerald", label: "Forest" },
                { value: "graphite", label: "Graphite" },
              ]}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
            <div>
              <div className="text-[15px] leading-6 font-medium text-text">
                Interface density
              </div>
              <div className="text-[13px] leading-5 text-text-2">
                Controls compact vs spacious rhythm.
              </div>
            </div>
            <SegmentedControl<DensityPreset>
              aria-label="Interface density"
              value={prefs.density}
              onChange={(v) => updatePref("density", v)}
              options={[
                { value: "compact", label: "Compact" },
                { value: "comfortable", label: "Comfortable" },
                { value: "spacious", label: "Spacious" },
              ]}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
            <div>
              <div className="text-[15px] leading-6 font-medium text-text">
                Corner radius
              </div>
              <div className="text-[13px] leading-5 text-text-2">
                Applies across buttons, inputs, and surfaces.
              </div>
            </div>
            <SegmentedControl<RadiusPreset>
              aria-label="Corner radius"
              value={prefs.radius}
              onChange={(v) => updatePref("radius", v)}
              options={[
                { value: "sharp", label: "4 px" },
                { value: "default", label: "8 px" },
                { value: "soft", label: "10 px" },
              ]}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
            <div>
              <div className="text-[15px] leading-6 font-medium text-text">
                Typography scale
              </div>
              <div className="text-[13px] leading-5 text-text-2">
                Base body text size across reports and forms.
              </div>
            </div>
            <SegmentedControl<TypeScalePreset>
              aria-label="Typography scale"
              value={prefs.typeScale}
              onChange={(v) => updatePref("typeScale", v)}
              options={[
                { value: "sm", label: "14 px" },
                { value: "md", label: "15 px" },
                { value: "lg", label: "16 px" },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section
        title="Configured adapters"
        description="Provider enablement, configuration status, and credit cost per call."
        divider
      >
        {error ? (
          <InlineAlert
            tone="danger"
            code={error.code}
            message={error.message}
            onRetry={load}
          />
        ) : null}

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : !data || data.adapters.length === 0 ? (
          <EmptyState
            icon={<Settings className="w-5 h-5" strokeWidth={1.75} />}
            description="No adapters reported by the server."
          />
        ) : (
          <DataTable
            rows={data.adapters}
            getRowKey={(a) => a.name}
            columns={[
              {
                key: "name",
                header: "Adapter",
                render: (a) => (
                  <span className="font-mono text-[13px] text-text">
                    {a.name}
                  </span>
                ),
              },
              {
                key: "enabled",
                header: "Enabled",
                render: (a) => (
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-text-2">
                    <StatusDot tone={a.enabled ? "success" : "muted"} />
                    <span>{a.enabled ? "Enabled" : "Disabled"}</span>
                  </span>
                ),
              },
              {
                key: "configured",
                header: "Configured",
                render: (a) => (
                  <span className="font-mono text-[12px] text-text-2">
                    {a.configured ? "yes" : "no"}
                  </span>
                ),
              },
              {
                key: "credits",
                header: "Credits / call",
                numeric: true,
                render: (a) => (
                  <span className="font-mono text-[12px] text-text-2">
                    {String(a.creditsPerCall)}
                  </span>
                ),
              },
              {
                key: "error",
                header: "Last error",
                render: (a) =>
                  a.lastError ? (
                    <span className="font-mono text-[12px] text-danger">
                      {a.lastError.code}: {a.lastError.message}
                    </span>
                  ) : (
                    <span className="text-text-3">—</span>
                  ),
              },
            ]}
          />
        )}
      </Section>
    </div>
  );
}
