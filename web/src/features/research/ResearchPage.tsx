import { Download, FileText, Layers, Send } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Button,
  DataTable,
  EmptyState,
  EvidenceLabel,
  Field,
  InlineAlert,
  Input,
  PageHeader,
  RESEARCH_TRACE_STAGES,
  ResearchTrace,
  Section,
  Skeleton,
  StatusDot,
  type ResearchTraceStep,
} from "../../components/ui";
import {
  api,
  API_BASE_URL,
  ApiClientError,
  type ResearchDetailResponse,
  type ResearchReportResponse,
} from "../../lib/api";
import { EvidenceDrawer } from "./EvidenceDrawer";
import { getEmptySectionNote, getSessionBanner } from "./report-helpers";

interface ActivityEntry {
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
}

interface ReportClaim {
  id?: string;
  text: string;
  state: string;
}

interface ReportChartSpec {
  type: "bar" | "line";
  title: string;
  xKey: string;
  series: string[];
  data: Array<Record<string, string | number>>;
}

interface ReportMethodology {
  playbooks?: string[];
  tasksPlanned?: Array<{
    registryId: string;
    capability: string;
    purpose: string;
    estimatedCredits: number;
  }>;
  apisCalled?: Array<{
    registryId: string;
    ok: boolean;
    credits: number;
    cacheHit: boolean;
    durationMs?: number;
  }>;
  creditsUsed?: number;
  claimsAccepted?: number;
  claimsDropped?: number;
  cacheHits?: number;
  savedByCacheCredits?: number;
  timings?: {
    totalMs?: number;
  };
  stopReason?: string;
}

function deriveTraceSteps(
  status: string,
  activity: ActivityEntry[],
  hasReport: boolean,
): ResearchTraceStep[] {
  const seen = new Set(activity.map((a) => a.type));
  const isDone = status === "COMPLETED" || status === "PARTIAL";
  const isFailed = status === "FAILED" || status === "CANCELLED";

  let activeIdx = 0;
  if (hasReport || isDone) activeIdx = 7;
  else if (seen.has("report")) activeIdx = 6;
  else if (seen.has("claim")) activeIdx = 4;
  else if (seen.has("api") || seen.has("task")) activeIdx = 3;
  else if (seen.has("plan")) activeIdx = 2;
  else if (seen.has("understand")) activeIdx = 1;

  return RESEARCH_TRACE_STAGES.map((step, idx) => {
    if (isDone || idx < activeIdx) {
      return { ...step, state: "done" };
    }
    if (idx === activeIdx) {
      return { ...step, state: isFailed ? "failed" : "running" };
    }
    return { ...step, state: "pending" };
  });
}

function formatSectionHeading(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}

export function ResearchPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<ResearchDetailResponse | null>(null);
  const [report, setReport] = useState<ResearchReportResponse["report"] | null>(
    null,
  );
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [followup, setFollowup] = useState("");
  const [submittingAction, setSubmittingAction] = useState(false);
  const [showAllSources, setShowAllSources] = useState(false);

  const loadSession = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getResearch(id);
      setDetail(res);
      try {
        const rep = await api.getResearchReport(id);
        setReport(rep.report);
      } catch {
        setReport(null);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ code: err.code, message: err.message });
      } else {
        setError({
          message: "Couldn't load the research session. Check the server is running.",
        });
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  // Subscribe to SSE live events while session is active
  useEffect(() => {
    if (!id) return;
    const es = new EventSource(`${API_BASE_URL}/api/research/${id}/events`);
    const eventTypes = [
      "understand",
      "plan",
      "task",
      "api",
      "claim",
      "gap",
      "report",
      "done",
    ];
    for (const type of eventTypes) {
      es.addEventListener(type, (msg) => {
        try {
          const parsed = JSON.parse((msg as MessageEvent).data) as ActivityEntry;
          setActivity((prev) => [...prev, parsed]);
          if (type === "done" || type === "report") {
            void loadSession();
          }
        } catch {
          // ignore malformed SSE frame
        }
      });
    }
    es.onerror = () => {
      es.close();
    };
    return () => {
      es.close();
    };
  }, [id, loadSession]);

  const handleFollowup = async (e: FormEvent) => {
    e.preventDefault();
    if (!id || !followup.trim()) return;
    setSubmittingAction(true);
    try {
      const res = await api.followupResearch(id, { question: followup.trim() });
      setFollowup("");
      navigate(`/research/${res.id}`);
    } catch (err) {
      setError({
        code: err instanceof ApiClientError ? err.code : undefined,
        message: err instanceof Error ? err.message : "Follow-up failed",
      });
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleDeeper = async () => {
    if (!id) return;
    setSubmittingAction(true);
    try {
      const res = await api.deeperResearch(id);
      navigate(`/research/${res.id}`);
    } catch (err) {
      setError({
        code: err instanceof ApiClientError ? err.code : undefined,
        message: err instanceof Error ? err.message : "Go deeper failed",
      });
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!detail) return;
    const lines = [
      `# ${detail.session.question}`,
      "",
      `- Mode: ${detail.session.mode}`,
      `- Status: ${detail.session.status}`,
      `- Credits: ${detail.session.creditsUsed} / ${detail.session.budgetCredits}`,
      detail.session.stopReason ? `- Stop reason: ${detail.session.stopReason}` : "",
      "",
      "## Report",
      "```json",
      JSON.stringify(report?.sections ?? {}, null, 2),
      "```",
    ].filter(Boolean);

    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `research-${detail.session.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const traceSteps = useMemo(
    () =>
      detail
        ? deriveTraceSteps(detail.session.status, activity, Boolean(report))
        : [],
    [detail, activity, report],
  );

  if (loading && !detail) {
    return (
      <div className="max-w-[1200px] mx-auto space-y-8">
        <div className="space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-8 w-2/3" />
        </div>
        <Skeleton className="h-6 w-full max-w-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-12">
          <div className="space-y-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <div className="space-y-4">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (error && !detail) {
    return (
      <div className="max-w-[960px] mx-auto">
        <InlineAlert
          tone="danger"
          code={error.code}
          message={error.message}
          onRetry={loadSession}
        />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="max-w-[960px] mx-auto">
        <EmptyState
          icon={<FileText className="w-5 h-5" strokeWidth={1.75} />}
          title="Session not found"
          description="The requested research session could not be loaded."
        />
      </div>
    );
  }

  const { session, tasks } = detail;
  const trimmedTasks = tasks.filter((t) => t.status === "SKIPPED");
  const isRunning = session.status === "QUEUED" || session.status === "RUNNING";
  const pct =
    session.budgetCredits > 0
      ? Math.min(100, Math.round((session.creditsUsed / session.budgetCredits) * 100))
      : 0;
  const budgetTone = pct >= 80 ? "bg-warning" : "bg-accent";

  const sectionsObj =
    report && typeof report.sections === "object" && report.sections !== null
      ? (report.sections as Record<string, unknown>)
      : null;
  const methodologyObj =
    sectionsObj?.methodology &&
    typeof sectionsObj.methodology === "object" &&
    sectionsObj.methodology !== null
      ? (sectionsObj.methodology as ReportMethodology)
      : null;

  const sourceList =
    sectionsObj && Array.isArray(sectionsObj.sources)
      ? (sectionsObj.sources as Array<{
          url?: string;
          title?: string;
        }>)
      : [];

  return (
    <div className="max-w-[1200px] mx-auto">
      <PageHeader
        eyebrow={`${session.mode} · ${session.id}`}
        title={session.question}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleDeeper}
              loading={submittingAction}
              icon={<Layers className="w-4 h-4" strokeWidth={1.75} />}
            >
              Go deeper
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleExportMarkdown}
              icon={<Download className="w-4 h-4" strokeWidth={1.75} />}
            >
              Export Markdown
            </Button>
          </>
        }
      />

      <div className="mt-6 space-y-3">
        <ResearchTrace steps={traceSteps} />
        {(() => {
          const totalMs =
            typeof methodologyObj?.timings?.totalMs === "number"
              ? methodologyObj.timings.totalMs
              : null;
          const banner = getSessionBanner(session.stopReason, {
            skippedTasks: trimmedTasks.map((t) => t.registryId),
            totalMs,
          });
          return banner ? (
            <InlineAlert tone={banner.tone} message={banner.message} />
          ) : null;
        })()}
        {error ? (
          <InlineAlert tone="danger" code={error.code} message={error.message} />
        ) : null}
      </div>

      <div className="mt-10 grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-12 items-start">
        {/* Main reading column */}
        <div className="min-w-0">
          {isRunning && activity.length > 0 ? (
            <Section title="Execution log" description="Live API calls and stage updates.">
              <div className="bg-surface-dark text-surface-dark-fg rounded-lg p-4 font-mono text-[12px] leading-5 space-y-1.5 max-h-72 overflow-y-auto">
                {activity.slice(-15).map((ev, idx) => {
                  const apiName =
                    typeof ev.data.registryId === "string"
                      ? ev.data.registryId
                      : typeof ev.data.api === "string"
                        ? ev.data.api
                        : ev.type;
                  const credits =
                    typeof ev.data.credits === "number" ? ev.data.credits : null;
                  const ok = ev.data.ok !== false;
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-4 py-1 border-b border-surface-dark-fg/10 last:border-0"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <StatusDot tone={ok ? "success" : "danger"} />
                        <span className="truncate">{apiName}</span>
                      </div>
                      <div className="flex items-center gap-3 text-surface-dark-fg/65 tabular-nums shrink-0">
                        {credits !== null ? <span>{credits} cr</span> : null}
                        <span>{new Date(ev.timestamp).toLocaleTimeString()}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Section>
          ) : null}

          {!report ? (
            <Section title="Report">
              <EmptyState
                icon={<FileText className="w-5 h-5" strokeWidth={1.75} />}
                description={
                  session.status === "FAILED"
                    ? "This session ended before a report could be synthesized."
                    : "Sections will appear here as synthesis completes."
                }
              />
            </Section>
          ) : (
            <div className="max-w-[68ch]">
              {Object.entries(report.sections).map(([key, value], sectionIdx) => {
                // Hide null chart or empty sections without an explanatory note
                if (value === null || value === undefined) {
                  return null;
                }
                if (Array.isArray(value) && value.length === 0) {
                  const emptyNote = getEmptySectionNote(key, session.mode);
                  if (!emptyNote) return null;
                  return (
                    <Section
                      key={key}
                      title={formatSectionHeading(key)}
                      divider={sectionIdx > 0}
                    >
                      <p className="text-[13px] text-text-3">{emptyNote}</p>
                    </Section>
                  );
                }

                // Chart visualization (no raw JSON)
                if (key === "chart" && typeof value === "object") {
                  const chart = value as ReportChartSpec;
                  const primarySeries = chart.series[0] ?? "value";
                  const maxVal = Math.max(
                    1,
                    ...chart.data.map((d) => Number(d[primarySeries] ?? 0)),
                  );
                  return (
                    <Section
                      key={key}
                      title={chart.title || "Chart"}
                      divider={sectionIdx > 0}
                    >
                      {chart.type === "bar" ? (
                        <div className="space-y-2.5">
                          {chart.data.map((row, idx) => {
                            const label = String(row[chart.xKey] ?? `Item ${idx + 1}`);
                            const val = Number(row[primarySeries] ?? 0);
                            const widthPct = Math.max(4, Math.round((val / maxVal) * 100));
                            return (
                              <div key={idx} className="space-y-1">
                                <div className="flex justify-between text-[12px]">
                                  <span className="text-text truncate">{label}</span>
                                  <span className="font-mono text-text-2 tabular-nums">
                                    {val}
                                    {row.reviews !== undefined && primarySeries === "rating"
                                      ? ` (${row.reviews} reviews)`
                                      : ""}
                                  </span>
                                </div>
                                <div className="h-1.5 bg-surface-2 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-accent rounded-full"
                                    style={{ width: `${widthPct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <DataTable<Record<string, unknown>>
                          rows={chart.data}
                          getRowKey={(_, idx) => `chart_${idx}`}
                          columns={[
                            {
                              key: chart.xKey,
                              header: formatSectionHeading(chart.xKey),
                              render: (r) => String(r[chart.xKey] ?? "—"),
                            },
                            {
                              key: primarySeries,
                              header: formatSectionHeading(primarySeries),
                              numeric: true,
                              render: (r) => String(r[primarySeries] ?? "—"),
                            },
                          ]}
                        />
                      )}
                    </Section>
                  );
                }

                // Structured methodology (no raw JSON)
                if (key === "methodology" && typeof value === "object") {
                  const m = value as ReportMethodology;
                  return (
                    <Section
                      key={key}
                      title="Methodology"
                      divider={sectionIdx > 0}
                    >
                      <div className="space-y-6">
                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-border py-3 text-[12px]">
                          <div>
                            <dt className="text-text-3">Playbooks</dt>
                            <dd className="font-mono text-text mt-0.5">
                              {m.playbooks?.join(", ") || "—"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-text-3">Credits used</dt>
                            <dd className="font-mono text-text tabular-nums mt-0.5">
                              {m.creditsUsed ?? session.creditsUsed} cr
                            </dd>
                          </div>
                          <div>
                            <dt className="text-text-3">Claims</dt>
                            <dd className="font-mono text-text tabular-nums mt-0.5">
                              {m.claimsAccepted ?? 0} accepted · {m.claimsDropped ?? 0} dropped
                            </dd>
                          </div>
                          <div>
                            <dt className="text-text-3">Cache hits</dt>
                            <dd className="font-mono text-text tabular-nums mt-0.5">
                              {m.cacheHits ?? 0}
                            </dd>
                          </div>
                        </dl>

                        {m.tasksPlanned && m.tasksPlanned.length > 0 ? (
                          <div className="space-y-2">
                            <div className="text-[12px] text-text-3">
                              Planned tasks & rationale
                            </div>
                            <DataTable
                              rows={m.tasksPlanned}
                              getRowKey={(t, idx) => `${t.registryId}_${idx}`}
                              columns={[
                                {
                                  key: "registryId",
                                  header: "API",
                                  render: (t) => (
                                    <span className="font-mono text-[12px]">
                                      {t.registryId}
                                    </span>
                                  ),
                                },
                                {
                                  key: "purpose",
                                  header: "Why chosen",
                                  render: (t) => t.purpose,
                                },
                                {
                                  key: "credits",
                                  header: "Est.",
                                  numeric: true,
                                  render: (t) => `${t.estimatedCredits} cr`,
                                },
                              ]}
                            />
                          </div>
                        ) : null}
                      </div>
                    </Section>
                  );
                }

                // Sources list
                if (key === "sources" && Array.isArray(value)) {
                  const srcs = value as Array<{
                    recordId?: string;
                    url?: string;
                    title?: string;
                  }>;
                  const visibleSrcs = showAllSources ? srcs : srcs.slice(0, 10);
                  return (
                    <Section
                      key={key}
                      title={`Sources (${srcs.length})`}
                      divider={sectionIdx > 0}
                    >
                      <ul className="divide-y divide-border border-y border-border">
                        {visibleSrcs.map((s, idx) => (
                          <li key={s.recordId ?? idx} className="py-2.5 text-[13px]">
                            {s.url ? (
                              <a
                                href={s.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-accent hover:underline break-all"
                              >
                                {s.title || s.url}
                              </a>
                            ) : (
                              <span className="text-text-2">{s.title || "Source"}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                      {!showAllSources && srcs.length > 10 ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowAllSources(true)}
                          className="mt-3"
                        >
                          Show more ({srcs.length - 10} more)
                        </Button>
                      ) : null}
                    </Section>
                  );
                }

                return (
                  <Section
                    key={key}
                    title={formatSectionHeading(key)}
                    divider={sectionIdx > 0}
                  >
                    {Array.isArray(value) ? (
                      typeof (value[0] as Partial<ReportClaim>)?.text === "string" ? (
                        <div className="space-y-4">
                          {value.map((item, idx) => {
                            const claim = item as Partial<ReportClaim>;
                            return (
                              <div key={claim.id ?? idx} className="space-y-1">
                                <p className="text-[15px] leading-6 text-text">
                                  {claim.text}
                                </p>
                                <div className="flex items-center gap-3">
                                  {claim.state ? (
                                    <EvidenceLabel state={claim.state} />
                                  ) : null}
                                  {claim.id ? (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedClaimId(claim.id!)}
                                      className="text-[12px] leading-4 text-accent hover:underline cursor-pointer"
                                    >
                                      Inspect evidence
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : typeof value[0] === "object" && value[0] !== null ? (
                        <DataTable<Record<string, unknown>>
                          rows={value as Array<Record<string, unknown>>}
                          getRowKey={(_, idx) => `${key}_${idx}`}
                          columns={Object.keys(value[0] as Record<string, unknown>)
                            .slice(0, 5)
                            .map((colKey) => ({
                              key: colKey,
                              header: formatSectionHeading(colKey),
                              numeric:
                                typeof (value[0] as Record<string, unknown>)[colKey] ===
                                "number",
                              render: (row) => {
                                const cell = row[colKey];
                                return cell === null || cell === undefined
                                  ? "—"
                                  : typeof cell === "object"
                                    ? String(Object.values(cell as Record<string, unknown>)[0] ?? "—")
                                    : String(cell);
                              },
                            }))}
                        />
                      ) : (
                        <ul className="space-y-2 list-disc pl-5 text-[15px] leading-6 text-text">
                          {value.map((item, idx) => (
                            <li key={idx}>{String(item)}</li>
                          ))}
                        </ul>
                      )
                    ) : typeof value === "string" ? (
                      <p className="text-[15px] leading-6 text-text">{value}</p>
                    ) : (
                      <p className="text-[13px] text-text-2">
                        {String(value)}
                      </p>
                    )}
                  </Section>
                );
              })}
            </div>
          )}

          {/* Follow-up */}
          <Section title="Ask a follow-up" divider>
            <form onSubmit={handleFollowup} className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 max-w-[68ch]">
              <Field label="Follow-up question" htmlFor="followup-input" className="flex-1">
                <Input
                  id="followup-input"
                  type="text"
                  value={followup}
                  onChange={(e) => setFollowup(e.target.value)}
                  placeholder="Ask a follow-up question on this research..."
                />
              </Field>
              <Button
                type="submit"
                variant="primary"
                loading={submittingAction}
                disabled={followup.trim().length < 3}
                icon={<Send className="w-4 h-4" strokeWidth={1.75} />}
              >
                Follow up
              </Button>
            </form>
          </Section>
        </div>

        {/* Sticky right rail */}
        <aside className="lg:sticky lg:top-8 space-y-8 border-t lg:border-t-0 lg:border-l border-border pt-6 lg:pt-0 lg:pl-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[12px] leading-4">
              <span className="font-medium text-text-3">Credits used</span>
              <span className="font-mono text-text tabular-nums">
                {session.creditsUsed} / {session.budgetCredits} cr
              </span>
            </div>
            <div className="h-1 bg-surface-2 rounded-full overflow-hidden">
              <div
                className={`h-full transition-[width] duration-200 ${budgetTone}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="text-[11px] leading-4 font-mono text-text-3 tabular-nums">
              Credits used: {session.creditsUsed} · Saved by cache:{" "}
              {methodologyObj?.savedByCacheCredits ?? 0} (
              {methodologyObj?.cacheHits ?? 0} calls)
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[12px] leading-4 font-medium text-text-3">
              Sources ({sourceList.length})
            </div>
            {sourceList.length === 0 ? (
              <p className="text-[13px] text-text-3">No sources recorded yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {sourceList.slice(0, 7).map((src, i) => (
                  <li key={i} className="text-[13px] leading-5 truncate">
                    {src.url ? (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-text-2 hover:text-accent hover:underline"
                      >
                        {src.title || src.url}
                      </a>
                    ) : (
                      <span className="text-text-2">{src.title}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <div className="text-[12px] leading-4 font-medium text-text-3">
              Plan tasks ({tasks.length})
            </div>
            {tasks.length === 0 ? (
              <p className="text-[13px] text-text-3">No tasks recorded yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {tasks.slice(0, 7).map((t) => (
                  <div key={t.id} className="py-2 flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-mono text-text-2 truncate">{t.registryId}</span>
                    <StatusDot
                      tone={
                        t.status === "COMPLETED"
                          ? "success"
                          : t.status === "FAILED"
                            ? "danger"
                            : t.status === "SKIPPED"
                              ? "warning"
                              : "muted"
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {trimmedTasks.length > 0 ? (
            <div className="space-y-1 pt-2 border-t border-border">
              <div className="text-[12px] leading-4 font-medium text-warning">
                Skipped due to budget ({trimmedTasks.length})
              </div>
              <ul className="space-y-1 text-[12px] font-mono text-text-3">
                {trimmedTasks.map((t) => (
                  <li key={t.id} className="truncate">
                    {t.registryId}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>
      </div>

      <EvidenceDrawer
        claimId={selectedClaimId}
        onClose={() => setSelectedClaimId(null)}
      />
    </div>
  );
}
