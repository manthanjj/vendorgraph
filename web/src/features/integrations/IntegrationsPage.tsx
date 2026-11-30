import { useCallback, useEffect, useState } from "react";
import type { IntegrationsResponse } from "@vendorgraph/shared";
import {
  EmptyState,
  ErrorBanner,
  Skeleton,
  StateBadge,
} from "../../components/ui";
import { api, ApiClientError } from "../../lib/api";

export function IntegrationsPage() {
  const [data, setData] = useState<IntegrationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [maturity, setMaturity] = useState("");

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
          err instanceof Error ? err.message : "Failed to load integrations",
      });
    } finally {
      setLoading(false);
    }
  }, [q, category, maturity]);

  useEffect(() => {
    void load();
  }, [load]);

  const endpoints = data?.endpoints ?? [];
  const maturityCounts = data?.maturityCounts ?? {};

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-base font-semibold text-zinc-100">Integrations</h1>
        <p className="text-xs text-zinc-400">
          Registry endpoints with gate-computed maturity, Scrapingdog-reported
          reliability, and our own measured calls.
        </p>
      </div>

      {error ? (
        <ErrorBanner code={error.code} message={error.message} onRetry={load} />
      ) : null}

      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
        {[
          "DISCOVERED",
          "DOCUMENTED",
          "IMPLEMENTED",
          "TESTED",
          "LIVE_VERIFIED",
          "PRODUCTION_READY",
        ].map((m) => (
          <div
            key={m}
            className="border border-zinc-800 bg-zinc-900/30 rounded px-2.5 py-2"
          >
            <div className="text-[10px] font-mono text-zinc-400 truncate">
              {m}
            </div>
            <div className="text-base font-mono font-semibold text-zinc-100">
              {maturityCounts[m] ?? 0}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search id or name..."
          className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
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
          <option value="other">other</option>
        </select>
        <select
          value={maturity}
          onChange={(e) => setMaturity(e.target.value)}
          className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
        >
          <option value="">All maturities</option>
          <option value="TESTED">TESTED</option>
          <option value="IMPLEMENTED">IMPLEMENTED</option>
          <option value="LIVE_VERIFIED">LIVE_VERIFIED</option>
          <option value="PRODUCTION_READY">PRODUCTION_READY</option>
        </select>
      </div>

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : endpoints.length === 0 ? (
        <EmptyState
          title="No matching endpoints"
          description="Adjust your filters to view registered endpoints."
        />
      ) : (
        <div className="border border-zinc-800 rounded overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-900/60 border-b border-zinc-800 text-zinc-400 font-mono text-[11px]">
              <tr>
                <th className="px-3 py-2">Endpoint</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Maturity</th>
                <th className="px-3 py-2">Credits</th>
                <th className="px-3 py-2">Reported by Scrapingdog</th>
                <th className="px-3 py-2">Measured by us</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {endpoints.map((ep) => (
                <tr key={ep.id} className="hover:bg-zinc-900/30">
                  <td className="px-3 py-2">
                    <div className="font-mono text-zinc-100">{ep.id}</div>
                    <div className="text-[11px] text-zinc-400">{ep.name}</div>
                  </td>
                  <td className="px-3 py-2 font-mono text-zinc-300">
                    {ep.category}
                  </td>
                  <td className="px-3 py-2">
                    <StateBadge state={ep.maturity} />
                  </td>
                  <td className="px-3 py-2 font-mono text-zinc-300">
                    {ep.estimatedCredits}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-zinc-300">
                    {ep.reportedByProvider ? (
                      <div>
                        <div>
                          30d:{" "}
                          {ep.reportedByProvider.successRate30d !== null
                            ? `${ep.reportedByProvider.successRate30d}%`
                            : "—"}
                        </div>
                        <div className="text-zinc-500">
                          read {ep.reportedByProvider.readAt}
                        </div>
                      </div>
                    ) : (
                      <span className="text-zinc-500">Not verified</span>
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-zinc-300">
                    {ep.measuredByUs.notEnoughData ? (
                      <span className="text-zinc-500">
                        not enough data ({ep.measuredByUs.totalCalls} calls)
                      </span>
                    ) : (
                      <div>
                        ok:{" "}
                        {ep.measuredByUs.successRateAllTime !== null
                          ? `${Math.round(ep.measuredByUs.successRateAllTime * 100)}%`
                          : "—"}{" "}
                        · {ep.measuredByUs.avgLatencyMs ?? "—"}ms
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
