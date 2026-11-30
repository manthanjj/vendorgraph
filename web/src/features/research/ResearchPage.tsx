import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Download, Layers, Send } from "lucide-react";
import {
  Button,
  EmptyState,
  ErrorBanner,
  Skeleton,
  StateBadge,
} from "../../components/ui";
import {
  api,
  API_BASE_URL,
  ApiClientError,
  type ResearchDetailResponse,
  type ResearchReportResponse,
} from "../../lib/api";
import { EvidenceDrawer } from "./EvidenceDrawer";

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
        setError({ message: "Failed to load research session" });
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

  if (loading && !detail) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-7 w-2/3" />
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr_280px] gap-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (error && !detail) {
    return (
      <ErrorBanner
        code={error.code}
        message={error.message}
        onRetry={loadSession}
      />
    );
  }

  if (!detail) {
    return (
      <EmptyState
        title="Session not found"
        description="The requested research session could not be loaded."
      />
    );
  }

  const { session, tasks } = detail;
  const trimmedTasks = tasks.filter((t) => t.status === "SKIPPED");
  const pct =
    session.budgetCredits > 0
      ? Math.min(100, Math.round((session.creditsUsed / session.budgetCredits) * 100))
      : 0;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="border-b border-zinc-800 pb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-zinc-700 text-zinc-300">
              {session.mode}
            </span>
            <StateBadge state={session.status} />
            <span className="text-[11px] font-mono text-zinc-500">
              {session.id}
            </span>
          </div>
          <h1 className="text-base font-semibold text-zinc-100">
            {session.question}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={handleDeeper}
            disabled={submittingAction}
          >
            <Layers className="w-3.5 h-3.5" />
            Go deeper
          </Button>
          <Button variant="secondary" onClick={handleExportMarkdown}>
            <Download className="w-3.5 h-3.5" />
            Export Markdown
          </Button>
        </div>
      </div>

      {session.stopReason ? (
        <div className="border border-amber-800/70 bg-amber-950/30 rounded px-3 py-2 text-xs text-amber-200 font-mono">
          Stop reason: {session.stopReason}
        </div>
      ) : null}

      {error ? (
        <ErrorBanner code={error.code} message={error.message} />
      ) : null}

      {/* 3-column desktop / stacked mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr_280px] gap-4 items-start">
        {/* Left: Plan tasks */}
        <section className="border border-zinc-800 bg-zinc-900/20 rounded p-3 space-y-2">
          <h2 className="text-xs font-mono uppercase tracking-wider text-zinc-400">
            Plan Tasks ({tasks.length})
          </h2>
          {tasks.length === 0 ? (
            <p className="text-xs text-zinc-500">No tasks recorded yet.</p>
          ) : (
            <div className="space-y-1.5">
              {tasks.map((t) => (
                <div
                  key={t.id}
                  className="border border-zinc-800 bg-zinc-950 rounded p-2 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-zinc-200 truncate">
                      {t.capability}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      {t.status}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-zinc-500 truncate">
                    {t.registryId}
                  </div>
                  {t.skipReason ? (
                    <div className="text-[10px] text-amber-400">
                      {t.skipReason}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Centre: Report sections */}
        <section className="border border-zinc-800 bg-zinc-900/20 rounded p-4 space-y-4">
          <h2 className="text-xs font-mono uppercase tracking-wider text-zinc-400">
            Research Report
          </h2>
          {!report ? (
            <EmptyState
              title="No report generated yet"
              description={
                session.status === "FAILED"
                  ? "This session ended before a report could be synthesized."
                  : "Sections will render here as the engine completes synthesis."
              }
            />
          ) : (
            <div className="space-y-4">
              {Object.entries(report.sections).map(([key, value]) => (
                <div
                  key={key}
                  className="border border-zinc-800 bg-zinc-950 rounded p-3 space-y-2"
                >
                  <div className="text-xs font-mono uppercase tracking-wider text-indigo-400">
                    {key}
                  </div>
                  {Array.isArray(value) ? (
                    <div className="space-y-2">
                      {value.map((item, idx) => {
                        const maybeClaim = item as Partial<ReportClaim>;
                        if (maybeClaim && typeof maybeClaim.text === "string") {
                          return (
                            <div
                              key={maybeClaim.id ?? idx}
                              className="flex items-start justify-between gap-2 text-xs border-b border-zinc-900 pb-2 last:border-0 last:pb-0"
                            >
                              <button
                                type="button"
                                disabled={!maybeClaim.id}
                                onClick={() =>
                                  maybeClaim.id && setSelectedClaimId(maybeClaim.id)
                                }
                                className="text-left text-zinc-200 hover:text-indigo-300 disabled:hover:text-zinc-200"
                              >
                                {maybeClaim.text}
                              </button>
                              {maybeClaim.state ? (
                                <StateBadge state={maybeClaim.state} />
                              ) : null}
                            </div>
                          );
                        }
                        return (
                          <pre
                            key={idx}
                            className="text-[11px] font-mono text-zinc-300 overflow-x-auto"
                          >
                            {JSON.stringify(item, null, 2)}
                          </pre>
                        );
                      })}
                    </div>
                  ) : typeof value === "string" ? (
                    <p className="text-xs text-zinc-200 leading-relaxed">
                      {value}
                    </p>
                  ) : (
                    <pre className="text-[11px] font-mono text-zinc-300 overflow-x-auto">
                      {JSON.stringify(value, null, 2)}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Follow-up form */}
          <form
            onSubmit={handleFollowup}
            className="pt-3 border-t border-zinc-800 flex gap-2"
          >
            <input
              type="text"
              value={followup}
              onChange={(e) => setFollowup(e.target.value)}
              placeholder="Ask a follow-up question on this research..."
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
            />
            <Button
              type="submit"
              disabled={submittingAction || followup.trim().length < 3}
            >
              <Send className="w-3.5 h-3.5" />
              Follow up
            </Button>
          </form>
        </section>

        {/* Right: Live activity & budget */}
        <section className="border border-zinc-800 bg-zinc-900/20 rounded p-3 space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-400">Budget</span>
              <span className="text-zinc-200">
                {session.creditsUsed} / {session.budgetCredits} cr
              </span>
            </div>
            <div className="h-1.5 bg-zinc-900 rounded overflow-hidden border border-zinc-800">
              <div
                className="h-full bg-indigo-500"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {trimmedTasks.length > 0 ? (
            <div className="border border-amber-800/60 bg-amber-950/30 rounded p-2 text-[11px] text-amber-200">
              {trimmedTasks.length} lowest-priority task(s) trimmed to fit budget.
            </div>
          ) : null}

          <div className="space-y-1.5">
            <h2 className="text-xs font-mono uppercase tracking-wider text-zinc-400">
              Live Activity
            </h2>
            {activity.length === 0 ? (
              <p className="text-xs text-zinc-500">
                No live SSE events received in this view.
              </p>
            ) : (
              <div className="space-y-1 max-h-80 overflow-y-auto font-mono text-[11px]">
                {activity.map((ev, idx) => (
                  <div
                    key={idx}
                    className="border border-zinc-800 bg-zinc-950 rounded px-2 py-1"
                  >
                    <span className="text-indigo-400">{ev.type}</span>{" "}
                    <span className="text-zinc-500">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <EvidenceDrawer
        claimId={selectedClaimId}
        onClose={() => setSelectedClaimId(null)}
      />
    </div>
  );
}
