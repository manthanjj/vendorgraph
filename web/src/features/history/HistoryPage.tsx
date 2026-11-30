import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  EmptyState,
  ErrorBanner,
  Skeleton,
  StateBadge,
} from "../../components/ui";
import { api, ApiClientError, type ResearchSessionSummary } from "../../lib/api";

export function HistoryPage() {
  const [sessions, setSessions] = useState<ResearchSessionSummary[]>([]);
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
          err instanceof Error ? err.message : "Failed to load research history",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-base font-semibold text-zinc-100">
            Research history
          </h1>
          <p className="text-xs text-zinc-400">
            Past and active research sessions, newest first.
          </p>
        </div>
        <Link to="/">
          <Button>New research</Button>
        </Link>
      </div>

      {error ? (
        <ErrorBanner code={error.code} message={error.message} onRetry={load} />
      ) : null}

      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : sessions.length === 0 ? (
        <EmptyState
          title="No research sessions yet"
          description="Ask a question on the Ask page to start your first research session."
          action={
            <Link to="/">
              <Button>Ask a question</Button>
            </Link>
          }
        />
      ) : (
        <div className="border border-zinc-800 rounded overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-900/60 border-b border-zinc-800 text-zinc-400 font-mono text-[11px]">
              <tr>
                <th className="px-3 py-2">Question</th>
                <th className="px-3 py-2">Mode</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Credits</th>
                <th className="px-3 py-2">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {sessions.map((s) => (
                <tr key={s.id} className="hover:bg-zinc-900/30">
                  <td className="px-3 py-2">
                    <Link
                      to={`/research/${s.id}`}
                      className="text-zinc-100 hover:text-indigo-400 font-medium"
                    >
                      {s.question}
                    </Link>
                  </td>
                  <td className="px-3 py-2 font-mono text-zinc-300">
                    {s.mode}
                  </td>
                  <td className="px-3 py-2">
                    <StateBadge state={s.status} />
                  </td>
                  <td className="px-3 py-2 font-mono text-zinc-400">
                    {s.creditsUsed} / {s.budgetCredits}
                  </td>
                  <td className="px-3 py-2 font-mono text-zinc-500">
                    {new Date(s.createdAt).toLocaleString()}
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
