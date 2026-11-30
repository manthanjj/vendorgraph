import { ArrowRight, Building2, Check } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  DataTable,
  EmptyState,
  EvidenceLabel,
  Field,
  InlineAlert,
  Input,
  List,
  PageHeader,
  Row,
  Section,
  Skeleton,
  StatusDot,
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
            : "Couldn't load investigations. Check the server is running.",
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
              : "Couldn't start investigation. Check the server is running.",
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

  const combinedDiscoveries =
    discoveries.length > 0
      ? discoveries.map((d, i) => ({
          key: `${d.provider}-${i}`,
          provider: d.provider,
          category: d.category,
          class: d.class,
          confidence: d.confidence,
        }))
      : (activeDetail?.relationships ?? []).map((r) => ({
          key: r.id,
          provider: r.providerName,
          category: r.category,
          class: r.class,
          confidence: r.confidence,
        }));

  return (
    <div className="max-w-[960px] mx-auto">
      <PageHeader
        title="Company & Vendor"
        description="Inspect a fintech domain's observable third-party web supply chain."
        actions={
          <Link to="/vendorgraph/graph">
            <Button variant="secondary" size="sm">
              Supply Chain Graph
            </Button>
          </Link>
        }
      />

      <form
        onSubmit={handleSubmit}
        className="mt-8 flex flex-col md:flex-row md:items-end gap-4"
      >
        <Field label="Domain or company name" htmlFor="vg-target" className="flex-1">
          <Input
            id="vg-target"
            type="text"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="e.g., mobikwik.com or Mobikwik"
            className="font-mono"
            required
          />
        </Field>
        <Field label="Budget (cr)" htmlFor="vg-budget" className="w-full md:w-28">
          <Input
            id="vg-budget"
            type="number"
            min={1}
            max={2000}
            value={budgetCredits}
            onChange={(e) => setBudgetCredits(Number(e.target.value))}
            className="font-mono tabular-nums"
          />
        </Field>
        <label className="min-h-10 inline-flex items-center gap-2 text-[13px] text-text-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeHistory}
            onChange={(e) => setIncludeHistory(e.target.checked)}
            className="w-4 h-4 accent-accent"
          />
          <span>Include history</span>
        </label>
        <Button
          type="submit"
          variant="primary"
          loading={submitting}
          disabled={!target.trim()}
          icon={<ArrowRight className="w-4 h-4" strokeWidth={1.75} />}
        >
          Investigate
        </Button>
      </form>

      {error ? (
        <div className="mt-4">
          <InlineAlert
            tone="danger"
            code={error.code}
            message={error.message}
            onRetry={loadList}
          />
        </div>
      ) : null}

      {candidates.length > 0 ? (
        <Section title="Confirm domain" description="Select a candidate domain to investigate.">
          <div className="flex flex-wrap gap-2">
            {candidates.map((c) => (
              <Button
                key={c.domain}
                variant="secondary"
                size="sm"
                onClick={() => startWithTarget(c.domain)}
              >
                <span className="font-mono">{c.domain}</span>
              </Button>
            ))}
          </div>
        </Section>
      ) : null}

      {activeDetail && inv ? (
        <Section
          title={activeDetail.company.domain}
          description={`Investigation ${inv.id} · ${inv.status}`}
          divider
          actions={
            inv.status === "QUEUED" || inv.status === "RUNNING" ? (
              <Button variant="danger" size="sm" onClick={handleCancel}>
                Cancel
              </Button>
            ) : undefined
          }
        >
          <div className="space-y-6">
            <div className="space-y-1.5 max-w-xs">
              <div className="flex justify-between text-[12px] font-mono text-text-3 tabular-nums">
                <span>Credits used</span>
                <span className="text-text">
                  {inv.creditsUsed} / {inv.budgetCredits} cr
                </span>
              </div>
              <div className="h-1 bg-surface-2 rounded-full overflow-hidden">
                <div
                  className={`h-full ${pct >= 80 ? "bg-warning" : "bg-accent"}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            {inv.status === "PARTIAL" ? (
              <InlineAlert
                tone="warning"
                message={
                  warningLogs[0]?.message ??
                  "Partial investigation — some stages were skipped or failed."
                }
                code="PARTIAL"
              />
            ) : null}

            {/* Stage timeline */}
            <ol className="flex flex-wrap items-center gap-x-4 gap-y-2">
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
                  <li key={st} className="inline-flex items-center gap-1.5 text-[12px] font-mono">
                    {isFailed ? (
                      <StatusDot tone="danger" />
                    ) : isRunning ? (
                      <StatusDot tone="accent" pulse />
                    ) : isDone && !isSkipped ? (
                      <Check className="w-3.5 h-3.5 text-success" strokeWidth={1.75} />
                    ) : (
                      <StatusDot tone="muted" />
                    )}
                    <span
                      className={
                        isRunning
                          ? "text-accent font-semibold"
                          : isDone && !isSkipped
                            ? "text-text"
                            : "text-text-3"
                      }
                    >
                      {st}
                    </span>
                  </li>
                );
              })}
            </ol>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div className="space-y-3">
                <h3 className="text-[12px] leading-4 font-medium uppercase tracking-[0.06em] text-text-3">
                  API activity
                </h3>
                {apiLogs.length === 0 ? (
                  <p className="text-[13px] text-text-3">
                    No live SSE API calls recorded in this view.
                  </p>
                ) : (
                  <DataTable
                    rows={apiLogs}
                    getRowKey={(_, idx) => `log_${idx}`}
                    columns={[
                      {
                        key: "api",
                        header: "API",
                        render: (r) => (
                          <span className="inline-flex items-center gap-2 font-mono text-[12px]">
                            <StatusDot tone={r.ok ? "success" : "danger"} />
                            <span>{r.api}</span>
                          </span>
                        ),
                      },
                      {
                        key: "params",
                        header: "Target",
                        render: (r) => (
                          <span className="font-mono text-[12px] text-text-3 truncate max-w-[140px] block">
                            {r.params}
                          </span>
                        ),
                      },
                      {
                        key: "credits",
                        header: "Cr",
                        numeric: true,
                        render: (r) => (
                          <span className="font-mono text-[12px]">
                            {r.credits}
                            {r.cacheHit ? " (cache)" : ""}
                          </span>
                        ),
                      },
                    ]}
                  />
                )}
              </div>

              <div className="space-y-3">
                <h3 className="text-[12px] leading-4 font-medium uppercase tracking-[0.06em] text-text-3">
                  Discoveries ({combinedDiscoveries.length})
                </h3>
                {combinedDiscoveries.length === 0 ? (
                  <p className="text-[13px] text-text-3">
                    No providers discovered yet.
                  </p>
                ) : (
                  <List>
                    {combinedDiscoveries.map((item) => (
                      <Row
                        key={item.key}
                        trailing={
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[12px] text-text-3 tabular-nums">
                              {item.confidence.toFixed(2)}
                            </span>
                            <EvidenceLabel state={item.class} />
                          </div>
                        }
                      >
                        <div className="min-w-0">
                          <div className="text-[15px] leading-6 font-medium text-text truncate">
                            {item.provider}
                          </div>
                          <div className="text-[12px] font-mono text-text-3">
                            {item.category}
                          </div>
                        </div>
                      </Row>
                    ))}
                  </List>
                )}
              </div>
            </div>
          </div>
        </Section>
      ) : null}

      <Section title="Investigations" divider>
        {loadingList ? (
          <div className="space-y-3">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        ) : investigations.length === 0 ? (
          <EmptyState
            icon={<Building2 className="w-5 h-5" strokeWidth={1.75} />}
            title="No company investigations yet"
            description="Enter a fintech domain above to start an evidence-graded scan."
          />
        ) : (
          <DataTable
            rows={investigations}
            getRowKey={(item) => item.id}
            onRowClick={(item) => setActiveId(item.id)}
            columns={[
              {
                key: "id",
                header: "ID",
                render: (item) => (
                  <span className="font-mono text-[12px] text-accent">
                    {item.id}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Status",
                render: (item) => (
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-text-2">
                    <StatusDot
                      tone={
                        item.status === "COMPLETED"
                          ? "success"
                          : item.status === "FAILED"
                            ? "danger"
                            : item.status === "PARTIAL"
                              ? "warning"
                              : "accent"
                      }
                    />
                    <span>{item.status}</span>
                  </span>
                ),
              },
              {
                key: "stage",
                header: "Stage",
                render: (item) => (
                  <span className="font-mono text-[12px] text-text-3">
                    {item.stage}
                  </span>
                ),
              },
              {
                key: "credits",
                header: "Credits",
                numeric: true,
                render: (item) => (
                  <span className="font-mono text-[12px] text-text-2">
                    {item.creditsUsed} / {item.budgetCredits}
                  </span>
                ),
              },
              {
                key: "created",
                header: "Created",
                numeric: true,
                render: (item) => (
                  <span className="text-[12px] text-text-3">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                ),
              },
            ]}
          />
        )}
      </Section>
    </div>
  );
}
