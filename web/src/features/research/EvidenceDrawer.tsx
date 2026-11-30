import { useEffect, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import {
  ErrorBanner,
  Skeleton,
  StateBadge,
} from "../../components/ui";
import { api, ApiClientError, type ClaimEvidenceResponse } from "../../lib/api";

export function EvidenceDrawer({
  claimId,
  onClose,
}: {
  claimId: string | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ClaimEvidenceResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!claimId) {
      setData(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getClaimEvidence(claimId)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiClientError
            ? `${err.code}: ${err.message}`
            : "Failed to load claim evidence",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [claimId]);

  useEffect(() => {
    if (!claimId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [claimId, onClose]);

  if (!claimId) return null;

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
        aria-label="Claim evidence"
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
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : error ? (
          <ErrorBanner message={error} />
        ) : data ? (
          <div className="space-y-4">
            <div className="border border-zinc-800 bg-zinc-900/40 rounded p-3 space-y-2">
              <div className="flex items-center justify-between">
                <StateBadge state={data.claim.state} />
                <span className="text-[11px] font-mono text-zinc-400">
                  confidence: {data.claim.confidence.toFixed(2)}
                </span>
              </div>
              <p className="text-xs text-zinc-100 leading-relaxed">
                {data.claim.text}
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-zinc-300">
                Sources & Records ({data.evidences.length})
              </div>
              {data.evidences.length === 0 ? (
                <div className="text-xs text-zinc-500 border border-zinc-800 rounded p-3">
                  No evidence items attached.
                </div>
              ) : (
                data.evidences.map((ev) => {
                  const src = ev.source ?? ev.record?.source ?? null;
                  return (
                    <div
                      key={ev.id}
                      className="border border-zinc-800 rounded p-3 space-y-1.5 text-xs"
                    >
                      {src ? (
                        <div className="space-y-0.5">
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-indigo-400 hover:underline inline-flex items-center gap-1 break-all"
                          >
                            {src.title || src.url}
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <div className="text-[11px] font-mono text-zinc-500">
                            {src.publisher ? `${src.publisher} · ` : ""}
                            retrieved {new Date(src.retrievedAt).toLocaleString()}
                          </div>
                        </div>
                      ) : null}
                      {ev.quote ? (
                        <blockquote className="border-l-2 border-zinc-700 pl-2 text-zinc-300 text-[11px]">
                          {ev.quote}
                        </blockquote>
                      ) : null}
                      {ev.record ? (
                        <pre className="bg-zinc-900 p-2 rounded text-[10px] font-mono text-zinc-300 overflow-x-auto">
                          {JSON.stringify(ev.record.data, null, 2)}
                        </pre>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
