import { useEffect, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { ErrorBanner, Skeleton, StateBadge } from "../../components/ui";
import { api, API_BASE_URL, ApiClientError } from "../../lib/api";

export function RelationshipEvidenceDrawer({
  relationshipId,
  onClose,
}: {
  relationshipId: string | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<Awaited<
    ReturnType<typeof api.getRelationshipEvidence>
  > | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!relationshipId) {
      setData(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getRelationshipEvidence(relationshipId)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiClientError
            ? `${err.code}: ${err.message}`
            : "Failed to load relationship evidence",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [relationshipId]);

  useEffect(() => {
    if (!relationshipId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [relationshipId, onClose]);

  if (!relationshipId) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/60"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Relationship evidence"
        className="relative z-10 w-full max-w-md bg-zinc-950 border-l border-zinc-800 h-full overflow-y-auto p-4 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <h2 className="text-xs font-mono uppercase tracking-wider text-zinc-300">
            Evidence Replay
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close evidence drawer"
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : error ? (
          <ErrorBanner message={error} />
        ) : data ? (
          <div className="space-y-4">
            <div className="border border-zinc-800 bg-zinc-900/40 rounded p-3 space-y-2">
              <div className="flex items-center justify-between">
                <StateBadge state={data.relationship.class} />
                <span className="text-[11px] font-mono text-zinc-400">
                  confidence: {data.relationship.confidence.toFixed(2)}
                </span>
              </div>
              <div className="text-xs font-medium text-zinc-100">
                {data.relationship.companyDomain} → {data.relationship.providerName}
              </div>
              <div className="text-[11px] font-mono text-zinc-400">
                Rule: {data.relationship.ruleUsed}
              </div>
              <p className="text-xs text-zinc-300">{data.relationship.explanation}</p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-zinc-300">
                Evidence Items ({data.evidences.length})
              </div>
              {data.evidences.map((ev) => (
                <div
                  key={ev.id}
                  className="border border-zinc-800 rounded p-3 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-zinc-300">
                      {ev.method}
                    </span>
                    {ev.isArchived ? (
                      <span className="px-1.5 py-0.5 rounded border border-amber-700 bg-amber-950/50 text-amber-300 text-[10px] font-mono">
                        archived
                      </span>
                    ) : null}
                  </div>
                  <a
                    href={ev.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-400 hover:underline inline-flex items-center gap-1 break-all font-mono text-[11px]"
                  >
                    {ev.sourceUrl}
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                  <div className="text-[11px] font-mono text-zinc-500">
                    captured {new Date(ev.capturedAt).toLocaleString()}
                  </div>
                  {ev.excerpt ? (
                    <pre className="bg-zinc-900 p-2 rounded text-[11px] font-mono text-zinc-200 whitespace-pre-wrap break-all">
                      {ev.excerpt}
                    </pre>
                  ) : null}
                  {ev.screenshotArtifactId ? (
                    <img
                      src={`${API_BASE_URL}/api/artifacts/${ev.screenshotArtifactId}`}
                      alt="Page screenshot"
                      className="rounded border border-zinc-800 max-h-40 w-full object-cover"
                    />
                  ) : null}
                  <div className="text-[10px] font-mono text-zinc-500 space-y-0.5">
                    {ev.artifactSha256 ? (
                      <div>sha256: {ev.artifactSha256}</div>
                    ) : null}
                    {ev.apiCall ? (
                      <div>
                        api: {ev.apiCall.api} · {ev.apiCall.credits} cr ·{" "}
                        {ev.apiCall.durationMs} ms
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
