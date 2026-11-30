import { History, Plus, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  EmptyState,
  Field,
  InlineAlert,
  Input,
  PageHeader,
  Skeleton,
  StatusDot,
} from "../../components/ui";
import { api, ApiClientError, type ResearchSessionSummary } from "../../lib/api";

export function HistoryPage() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<ResearchSessionSummary[]>([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listResearch();
      setSessions(res.sessions);
    } catch (err) {
      setError({
        code: err instanceof ApiClientError ? err.code : undefined,
        message:
          err instanceof Error
            ? err.message
            : "Couldn't load research history. Check the server is running.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.question.toLowerCase().includes(q) ||
        s.mode.toLowerCase().includes(q) ||
        s.status.toLowerCase().includes(q),
    );
  }, [sessions, filter]);

  return (
    <div className="max-w-[960px] mx-auto">
      <PageHeader
        title="Research history"
        description="Past and active research sessions, newest first."
        actions={
          <Link to="/">
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="w-4 h-4" strokeWidth={1.75} />}
            >
              New research
            </Button>
          </Link>
        }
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

      <div className="mt-8 max-w-sm">
        <Field label="Filter sessions" htmlFor="history-filter">
          <div className="relative">
            <Search
              className="w-4 h-4 text-text-3 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <Input
              id="history-filter"
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search question, mode, or status..."
              className="pl-9"
            />
          </div>
        </Field>
      </div>

      <div className="mt-6">
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<History className="w-5 h-5" strokeWidth={1.75} />}
            title={sessions.length === 0 ? "No research sessions yet" : "No matching sessions"}
            description={
              sessions.length === 0
                ? "Ask a question on the Ask page to start your first research session."
                : "Try clearing or adjusting your filter."
            }
            action={
              sessions.length === 0 ? (
                <Link to="/">
                  <Button variant="primary" size="sm">
                    Ask a question
                  </Button>
                </Link>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => setFilter("")}>
                  Clear filter
                </Button>
              )
            }
          />
        ) : (
          <DataTable
            rows={filtered}
            getRowKey={(s) => s.id}
            onRowClick={(s) => navigate(`/research/${s.id}`)}
            columns={[
              {
                key: "question",
                header: "Question",
                render: (s) => (
                  <span className="font-medium text-text line-clamp-2">
                    {s.question}
                  </span>
                ),
              },
              {
                key: "mode",
                header: "Mode",
                render: (s) => (
                  <span className="font-mono text-[12px] text-text-2">
                    {s.mode}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Status",
                render: (s) => {
                  const tone =
                    s.status === "COMPLETED"
                      ? "success"
                      : s.status === "FAILED" || s.status === "CANCELLED"
                        ? "danger"
                        : s.status === "PARTIAL"
                          ? "warning"
                          : "accent";
                  return (
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-text-2">
                      <StatusDot tone={tone} pulse={s.status === "RUNNING"} />
                      <span>{s.status}</span>
                    </span>
                  );
                },
              },
              {
                key: "credits",
                header: "Credits",
                numeric: true,
                render: (s) => (
                  <span className="font-mono text-[12px] text-text-2">
                    {s.creditsUsed} / {s.budgetCredits}
                  </span>
                ),
              },
              {
                key: "createdAt",
                header: "Created",
                numeric: true,
                render: (s) => (
                  <span className="text-[12px] text-text-3">
                    {new Date(s.createdAt).toLocaleDateString()}
                  </span>
                ),
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
