import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, CheckCircle2, Circle, XCircle } from "lucide-react";
import {
  Button,
  EmptyState,
  ErrorBanner,
  Skeleton,
  StateBadge,
} from "../../components/ui";
import { api, API_BASE_URL, ApiClientError } from "../../lib/api";

const STAGES = [
  "QUEUED",
  "FETCHING_LIVE",
  "EXTRACTING",
  "CLASSIFYING",
  "ENRICHING",
  "FETCHING_HISTORY",
  "DIFFING",
  "GRAPHING",
] as const;

interface ApiLogRow {
  time: string;
  api: string;
  params: string;
  credits: number;
  ms?: number;
  cacheHit: boolean;
  ok: boolean;
}

interface DiscoveryRow {
  provider: string;
  category: string;
  class: string;
  confidence: number;
}

export function VendorGraphPage() {
  const [target, setTarget] = useState("");
  const [budgetCredits, setBudgetCredits] = useState(150);
  const [includeHistory, setIncludeHistory] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );
  const [candidates, setCandidates] = useState<
    Array<{ domain: string; title: string; url: string }>
  >([]);

  const [investigations, setInvestigations] = useState<
    Array<{
      id: string;
      companyId: string;
      status: string;
      stage: string;
      budgetCredits: number;
      creditsUsed: number;
      error: string | null;
      createdAt: string;
    }>
  >([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeDetail, setActiveDetail] = useState<Awaited<
    ReturnType<typeof api.getInvestigation>
  > | null>(null);
  const [apiLogs, setApiLogs] = useState<ApiLogRow[]>([]);
  const [discoveries, setDiscoveries] = useState<DiscoveryRow[]>([]);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await api.listInvestigations();
      setInvestigations(res.investigations);
    } catch (err) {
      setError({
        code: err instanceof ApiClientError ? err.code : undefined,
        message:
          err instanceof Error
            ? err.message
            : "Failed to load investigations",
      });
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    try {
      const detail = await api.getInvestigation(id);
      setActiveDetail(detail);
    } catch {
      // handled on main error state if needed
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!activeId) return;
    void loadDetail(activeId);
    setApiLogs([]);
    setDiscoveries([]);

    const es = new EventSource(
      `${API_BASE_URL}/api/vendorgraph/investigations/${activeId}/events`,
    );

    es.addEventListener("stage", () => {
      void loadDetail(activeId);
    });

    es.addEventListener("api", (msg) => {
      try {
        const parsed = JSON.parse((msg as MessageEvent).data) as {
          timestamp: string;
          data: {
            api?: string;
            url?: string;
            query?: string;
            provider?: string;
            ok?: boolean;
            credits?: number;
            durationMs?: number;
            cacheHit?: boolean;
          };
        };
        setApiLogs((prev) => [
          ...prev,
          {
            time: new Date(parsed.timestamp).toLocaleTimeString(),
            api: parsed.data.api ?? "unknown",
            params:
              parsed.data.url ??
              parsed.data.query ??
              parsed.data.provider ??
              "—",
            credits: parsed.data.credits ?? 0,
            ms: parsed.data.durationMs,
            cacheHit: Boolean(parsed.data.cacheHit),
            ok: Boolean(parsed.data.ok),
          },
        ]);
      } catch {
        // ignore
      }
    });

    es.addEventListener("discovery", (msg) => {
      try {
        const parsed = JSON.parse((msg as MessageEvent).data) as {
          data: DiscoveryRow;
        };
        setDiscoveries((prev) => [...prev, parsed.data]);
      } catch {
        // ignore
      }
    });

    es.addEventListener("done", () => {
      void loadDetail(activeId);
      void loadList();
      es.close();
    });

    es.onerror = () => {
      es.close();
    };

    return () => {
      es.close();
    };
  }, [activeId, loadDetail, loadList]);

  const startWithTarget = async (chosenTarget: string) => {
    setError(null);
    setCandidates([]);
    setSubmitting(true);
    try {
      const res = await api.createInvestigation({
        target: chosenTarget,
        budgetCredits,
        includeHistory,
      });
      setTarget("");
      setActiveId(res.id);
      await loadList();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "NEEDS_CONFIRMATION") {
        const details = err.details as
          | { candidates?: Array<{ domain: string; title: string; url: string }> }
          | undefined;
        setCandidates(details?.candidates ?? []);
        setError({ code: err.code, message: err.message });
      } else {
        setError({
          code: err instanceof ApiClientError ? err.code : undefined,
          message:
            err instanceof Error
              ? err.message
              : "Failed to start investigation",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!target.trim()) return;
    void startWithTarget(target.trim());
  };

  const handleCancel = async () => {
    if (!activeId) return;
    try {
      await api.cancelInvestigation(activeId);
      await loadDetail(activeId);
    } catch {
      // ignore
    }
  };

  const inv = activeDetail?.investigation;
  const pct =
    inv && inv.budgetCredits > 0
      ? Math.min(100, Math.round((inv.creditsUsed / inv.budgetCredits) * 100))
      : 0;
  const currentStageIdx = inv ? STAGES.indexOf(inv.stage as (typeof STAGES)[number]) : -1;
  const warningLogs =
    activeDetail?.logs.filter((l) => l.level === "warn" || l.level === "error") ??
    [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-zinc-100">
            Company & Vendor — Investigate
          </h1>
          <p className="text-xs text-zinc-400">
            Enter a fintech domain or company name to inspect its observable web
            supply chain.
          </p>
        </div>
        <Link to="/vendorgraph/graph">
          <Button variant="secondary">Industry & Blast Radius Graph</Button>
        </Link>
      </div>

      {error ? (
        <ErrorBanner code={error.code} message={error.message} onRetry={loadList} />
      ) : null}

      {candidates.length > 0 ? (
        <div className="border border-amber-800/70 bg-amber-950/20 rounded p-3 space-y-2">
          <div className="text-xs font-medium text-amber-200">
            Select a candidate domain to confirm:
          </div>
          <div className="flex flex-wrap gap-2">
            {candidates.map((c) => (
              <Button
                key={c.domain}
                variant="secondary"
                onClick={() => startWithTarget(c.domain)}
              >
                <span className="font-mono">{c.domain}</span>
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="border border-zinc-800 bg-zinc-900/30 rounded p-4 flex flex-wrap items-end gap-3"
      >
        <div className="flex-1 min-w-[220px]">
          <label
            htmlFor="vg-target"
            className="block text-xs font-medium text-zinc-300 mb-1"
          >
            Domain or company name
          </label>
          <input
            id="vg-target"
            type="text"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="e.g., mobikwik.com or Mobikwik"
            className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-1.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
            required
          />
        </div>
        <div className="w-28">
          <label
            htmlFor="vg-budget"
            className="block text-xs font-medium text-zinc-300 mb-1"
          >
            Budget (cr)
          </label>
          <input
            id="vg-budget"
            type="number"
            min={1}
            max={2000}
            value={budgetCredits}
            onChange={(e) => setBudgetCredits(Number(e.target.value))}
            className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-1.5 text-xs font-mono text-zinc-100 focus:outline-none focus:border-indigo-500"
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-zinc-300 py-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={includeHistory}
            onChange={(e) => setIncludeHistory(e.target.checked)}
            className="accent-indigo-500"
          />
          Include history
        </label>
        <Button type="submit" disabled={submitting || !target.trim()}>
          {submitting ? "Starting..." : "Investigate"}
          <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      </form>

      {/* Live / Selected Run View */}
      {activeDetail && inv ? (
        <div className="border border-zinc-800 bg-zinc-900/20 rounded p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-zinc-100">
                {activeDetail.company.domain}
              </span>
              <StateBadge state={inv.status} />
              <span className="text-[11px] font-mono text-zinc-500">
                {inv.id}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-40 space-y-1">
                <div className="flex justify-between text-[11px] font-mono text-zinc-400">
                  <span>Credits</span>
                  <span>
                    {inv.creditsUsed} / {inv.budgetCredits}
                  </span>
                </div>
                <div className="h-1.5 bg-zinc-900 rounded overflow-hidden border border-zinc-800">
                  <div
                    className="h-full bg-indigo-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              {inv.status === "QUEUED" || inv.status === "RUNNING" ? (
                <Button variant="danger" onClick={handleCancel}>
                  Cancel
                </Button>
              ) : null}
            </div>
          </div>

          {inv.status === "PARTIAL" ? (
            <div className="border border-amber-800/70 bg-amber-950/30 rounded p-3 text-xs text-amber-200 space-y-1">
              <div className="flex items-center gap-1.5 font-medium">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                Partial investigation — some steps were skipped or failed:
              </div>
              {warningLogs.map((l) => (
                <div key={l.id} className="font-mono text-[11px] text-amber-300">
                  [{l.stage}] {l.message}
                </div>
              ))}
            </div>
          ) : null}

          {/* Stage Stepper */}
          <div className="flex flex-wrap gap-2">
            {STAGES.map((st, idx) => {
              const isDone =
                inv.status === "COMPLETED" ||
                inv.status === "PARTIAL" ||
                (currentStageIdx > idx && currentStageIdx !== -1);
              const isRunning = inv.status === "RUNNING" && inv.stage === st;
              const isFailed = inv.status === "FAILED" && inv.stage === st;
              const isSkipped =
                !inv.includeHistory &&
                (st === "FETCHING_HISTORY" || st === "DIFFING");

              return (
                <div
                  key={st}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] font-mono ${
                    isFailed
                      ? "border-red-800 bg-red-950/40 text-red-300"
                      : isRunning
                        ? "border-indigo-500 bg-indigo-950/40 text-indigo-300"
                        : isSkipped
                          ? "border-zinc-800 bg-zinc-950 text-zinc-600"
                          : isDone
                            ? "border-emerald-800/70 bg-emerald-950/30 text-emerald-300"
                            : "border-zinc-800 bg-zinc-950 text-zinc-500"
                  }`}
                >
                  {isFailed ? (
                    <XCircle className="w-3 h-3" />
                  ) : isDone && !isSkipped ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <Circle className="w-3 h-3" />
                  )}
                  {st}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* API Activity Log */}
            <div className="space-y-1.5">
              <div className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                API Activity
              </div>
              {apiLogs.length === 0 ? (
                <div className="text-xs text-zinc-500 border border-zinc-800 rounded p-3">
                  No live SSE API calls recorded in this view.
                </div>
              ) : (
                <div className="border border-zinc-800 rounded overflow-x-auto max-h-60">
                  <table className="w-full text-left text-[11px] font-mono">
                    <thead className="bg-zinc-900/60 border-b border-zinc-800 text-zinc-400">
                      <tr>
                        <th className="px-2 py-1.5">Time</th>
                        <th className="px-2 py-1.5">API</th>
                        <th className="px-2 py-1.5">Target</th>
                        <th className="px-2 py-1.5">Cr</th>
                        <th className="px-2 py-1.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {apiLogs.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-2 py-1 text-zinc-500">{row.time}</td>
                          <td className="px-2 py-1 text-zinc-200">{row.api}</td>
                          <td className="px-2 py-1 text-zinc-400 truncate max-w-[160px]">
                            {row.params}
                          </td>
                          <td className="px-2 py-1 text-zinc-300">
                            {row.credits}
                            {row.cacheHit ? " (cache)" : ""}
                          </td>
                          <td className="px-2 py-1">
                            {row.ok ? (
                              <span className="text-emerald-400">ok</span>
                            ) : (
                              <span className="text-red-400">err</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Discoveries */}
            <div className="space-y-1.5">
              <div className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                Discoveries (
                {discoveries.length || activeDetail.relationships.length})
              </div>
              {discoveries.length === 0 &&
              activeDetail.relationships.length === 0 ? (
                <div className="text-xs text-zinc-500 border border-zinc-800 rounded p-3">
                  No providers discovered yet.
                </div>
              ) : (
                <div className="border border-zinc-800 rounded divide-y divide-zinc-800/80 max-h-60 overflow-y-auto">
                  {(discoveries.length > 0
                    ? discoveries.map((d, i) => ({
                        key: `${d.provider}-${i}`,
                        provider: d.provider,
                        category: d.category,
                        class: d.class,
                        confidence: d.confidence,
                      }))
                    : activeDetail.relationships.map((r) => ({
                        key: r.id,
                        provider: r.providerName,
                        category: r.category,
                        class: r.class,
                        confidence: r.confidence,
                      }))
                  ).map((item) => (
                    <div
                      key={item.key}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-medium text-zinc-100">
                          {item.provider}
                        </span>
                        <span className="ml-2 text-[10px] font-mono text-zinc-500">
                          {item.category}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-zinc-400">
                          {item.confidence.toFixed(2)}
                        </span>
                        <StateBadge state={item.class} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Past Investigations */}
      <div className="space-y-2">
        <div className="text-xs font-mono uppercase tracking-wider text-zinc-400">
          Investigations
        </div>
        {loadingList ? (
          <Skeleton className="h-24 w-full" />
        ) : investigations.length === 0 ? (
          <EmptyState
            title="No company investigations yet"
            description="Enter a fintech domain above to start an evidence-graded scan."
          />
        ) : (
          <div className="border border-zinc-800 rounded overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-900/60 border-b border-zinc-800 text-zinc-400 font-mono text-[11px]">
                <tr>
                  <th className="px-3 py-2">ID</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Stage</th>
                  <th className="px-3 py-2">Credits</th>
                  <th className="px-3 py-2">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {investigations.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setActiveId(item.id)}
                    className={`cursor-pointer hover:bg-zinc-900/40 ${
                      activeId === item.id ? "bg-zinc-900/60" : ""
                    }`}
                  >
                    <td className="px-3 py-2 font-mono text-indigo-400">
                      {item.id}
                    </td>
                    <td className="px-3 py-2">
                      <StateBadge state={item.status} />
                    </td>
                    <td className="px-3 py-2 font-mono text-zinc-400">
                      {item.stage}
                    </td>
                    <td className="px-3 py-2 font-mono text-zinc-400">
                      {item.creditsUsed} / {item.budgetCredits}
                    </td>
                    <td className="px-3 py-2 font-mono text-zinc-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
