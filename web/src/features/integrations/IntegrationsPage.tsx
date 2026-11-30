import type { IntegrationsResponse } from "@vendorgraph/shared";
import { ExternalLink, Plug, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  EmptyState,
  Field,
  InlineAlert,
  Input,
  PageHeader,
  Select,
  Skeleton,
  StatusDot,
  useToast,
} from "../../components/ui";
import { api, ApiClientError } from "../../lib/api";

const MATURITY_LABELS: Record<string, string> = {
  DISCOVERED: "Discovered",
  DOCUMENTED: "Documented",
  IMPLEMENTED: "Implemented",
  TESTED: "Tested",
  LIVE_VERIFIED: "Live verified",
  PRODUCTION_READY: "Production ready",
};

function formatMaturity(m: string): string {
  return MATURITY_LABELS[m] ?? m;
}

export function IntegrationsPage() {
  const { pushToast } = useToast();
  const [data, setData] = useState<IntegrationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [maturity, setMaturity] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getIntegrations({
        q: q || undefined,
        category: category || undefined,
        maturity: maturity || undefined,
      });
      setData(res);
    } catch (err) {
      setError({
        code: err instanceof ApiClientError ? err.code : undefined,
        message:
          err instanceof Error
            ? err.message
            : "Couldn't load integrations. Check the server is running.",
      });
    } finally {
      setLoading(false);
    }
  }, [q, category, maturity]);

  useEffect(() => {
    void load();
  }, [load]);

  const endpoints = useMemo(() => data?.endpoints ?? [], [data]);
  const maturityCounts = data?.maturityCounts ?? {};

  const selected = useMemo(() => {
    if (endpoints.length === 0) return null;
    return endpoints.find((e) => e.id === selectedId) ?? endpoints[0]!;
  }, [endpoints, selectedId]);

  return (
    <div className="max-w-[1200px] mx-auto">
      <PageHeader
        eyebrow="Developer / API Explorer"
        title="Integrations"
        description="Technical catalogue of registered endpoints with gate-computed maturity and live reliability telemetry."
      />

      {error ? (
        <div className="mt-6">
          <InlineAlert
            tone="danger"
            code={error.code}
            message={error.message}
            onRetry={load}
          />
        </div>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-3 border-y border-border py-4">
        {Object.entries(MATURITY_LABELS).map(([key, label]) => (
          <div key={key} className="flex items-baseline gap-2">
            <span className="text-[12px] text-text-3">{label}</span>
            <span className="font-mono text-[15px] font-semibold text-text tabular-nums">
              {maturityCounts[key] ?? 0}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Field label="Search" htmlFor="integrations-search">
          <div className="relative">
            <Search
              className="w-4 h-4 text-text-3 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <Input
              id="integrations-search"
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search id or name..."
              className="pl-9"
            />
          </div>
        </Field>
        <Field label="Category" htmlFor="integrations-category">
          <Select
            id="integrations-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            <option value="web">web</option>
            <option value="search">search</option>
            <option value="local">local</option>
            <option value="news">news</option>
            <option value="trends">trends</option>
            <option value="commerce">commerce</option>
            <option value="quick_commerce">quick_commerce</option>
            <option value="finance">finance</option>
            <option value="social">social</option>
            <option value="jobs">jobs</option>
            <option value="academic">academic</option>
            <option value="other">other</option>
          </Select>
        </Field>
        <Field label="Maturity" htmlFor="integrations-maturity">
          <Select
            id="integrations-maturity"
            value={maturity}
            onChange={(e) => setMaturity(e.target.value)}
          >
            <option value="">All maturities</option>
            <option value="TESTED">Tested</option>
            <option value="IMPLEMENTED">Implemented</option>
            <option value="LIVE_VERIFIED">Live verified</option>
            <option value="PRODUCTION_READY">Production ready</option>
          </Select>
        </Field>
      </div>

      {loading ? (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-[280px_1fr_280px] gap-8">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : !selected ? (
        <div className="mt-8">
          <EmptyState
            icon={<Plug className="w-5 h-5" strokeWidth={1.75} />}
            title="No matching endpoints"
            description="Adjust your search or filters to view registered endpoints."
          />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-[280px_1fr_280px] gap-8 items-start">
          {/* Left: Endpoint index */}
          <div className="border-t lg:border-t-0 lg:border-r border-border lg:pr-4 max-h-[560px] overflow-y-auto divide-y divide-border">
            {endpoints.map((ep) => {
              const active = ep.id === selected.id;
              const healthy =
                ep.state.enabled &&
                (ep.measuredByUs.successRate24h === null ||
                  ep.measuredByUs.successRate24h >= 0.9);
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => setSelectedId(ep.id)}
                  className={`w-full text-left py-3 px-2.5 flex items-center justify-between gap-2 transition-colors duration-120 cursor-pointer ${
                    active ? "bg-accent-soft text-accent" : "hover:bg-surface-2 text-text"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[13px] leading-5 font-medium truncate">
                      {ep.name}
                    </div>
                    <div className="font-mono text-[11px] text-text-3 truncate">
                      {ep.id} · {ep.category}
                    </div>
                  </div>
                  <StatusDot
                    tone={!ep.state.enabled ? "muted" : healthy ? "success" : "warning"}
                  />
                </button>
              );
            })}
          </div>

          {/* Center: Endpoint specification */}
          <div className="min-w-0 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-border">
              <div className="min-w-0">
                <div className="font-mono text-[12px] text-text-3">
                  {selected.provider} · {selected.category}
                </div>
                <h2 className="text-[20px] leading-7 font-semibold text-text mt-1">
                  {selected.name}
                </h2>
                <div className="font-mono text-[12px] text-accent mt-1">
                  {selected.id}
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  pushToast(
                    `${selected.id} (${formatMaturity(selected.maturity)}) — run npm run registry:smoke -- --id=${selected.id}`,
                    "info",
                  )
                }
              >
                Test endpoint
              </Button>
            </div>

            <p className="text-[15px] leading-6 text-text-2 max-w-[60ch]">
              {selected.description}
            </p>

            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-6 border-y border-border py-4 text-[13px]">
              <div>
                <dt className="text-[12px] text-text-3">Maturity</dt>
                <dd className="font-medium text-text mt-1">
                  {formatMaturity(selected.maturity)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-text-3">Estimated credits</dt>
                <dd className="font-mono text-text tabular-nums mt-1">
                  {selected.estimatedCredits} cr
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-text-3">Enabled</dt>
                <dd className="text-text mt-1">
                  {selected.state.enabled ? "Yes" : "Disabled"}
                </dd>
              </div>
            </dl>

            <div className="space-y-2">
              <div className="text-[12px] text-text-3">Capabilities</div>
              <div className="font-mono text-[12px] text-text-2">
                {selected.capabilities.join(", ") || "—"}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[12px] text-text-3">Used by playbooks</div>
              <div className="font-mono text-[12px] text-text-2">
                {selected.usedByPlaybooks.join(", ") || "None"}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-2 text-[13px]">
              <a
                href={selected.docsUrl}
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline inline-flex items-center gap-1.5"
              >
                <span>Documentation</span>
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
              </a>
              {selected.statusUrl ? (
                <a
                  href={selected.statusUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-text-2 hover:text-text hover:underline inline-flex items-center gap-1.5"
                >
                  <span>Provider status</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                </a>
              ) : null}
            </div>
          </div>

          {/* Right: Telemetry & Reliability */}
          <aside className="space-y-6 border-t lg:border-t-0 lg:border-l border-border pt-6 lg:pt-0 lg:pl-6">
            <div className="bg-surface-dark text-surface-dark-fg rounded-lg p-4 space-y-3 font-mono text-[12px]">
              <div className="text-[11px] uppercase tracking-[0.06em] text-surface-dark-fg/60">
                Measured by us
              </div>
              <div className="flex justify-between">
                <span className="text-surface-dark-fg/70">Total calls</span>
                <span className="tabular-nums">{selected.measuredByUs.totalCalls}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-surface-dark-fg/70">24h success</span>
                <span className="tabular-nums">
                  {selected.measuredByUs.successRate24h !== null
                    ? `${Math.round(selected.measuredByUs.successRate24h * 100)}%`
                    : "not enough data"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-surface-dark-fg/70">Avg latency</span>
                <span className="tabular-nums">
                  {selected.measuredByUs.avgLatencyMs !== null
                    ? `${selected.measuredByUs.avgLatencyMs} ms`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-surface-dark-fg/10">
                <span className="text-surface-dark-fg/70">Breaker</span>
                <span>{selected.breakerState}</span>
              </div>
            </div>

            <div className="space-y-2 text-[12px]">
              <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-text-3">
                Reported by provider
              </div>
              <div className="flex justify-between py-1.5 border-b border-border">
                <span className="text-text-2">30d success</span>
                <span className="font-mono text-text tabular-nums">
                  {selected.reportedByProvider?.successRate30d != null
                    ? `${selected.reportedByProvider.successRate30d}%`
                    : "not verified"}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-border">
                <span className="text-text-2">Avg latency</span>
                <span className="font-mono text-text tabular-nums">
                  {selected.reportedByProvider?.avgLatencyMs != null
                    ? `${selected.reportedByProvider.avgLatencyMs} ms`
                    : "—"}
                </span>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
