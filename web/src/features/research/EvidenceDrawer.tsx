import { ExternalLink, FileSearch } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Drawer,
  EmptyState,
  EvidenceLabel,
  InlineAlert,
  Skeleton,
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
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );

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
            ? { code: err.code, message: err.message }
            : { message: "Couldn't load claim evidence." },
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [claimId]);

  return (
    <Drawer
      open={Boolean(claimId)}
      onClose={onClose}
      title="Evidence Replay"
      subtitle={
        data
          ? `Confidence ${data.claim.confidence.toFixed(2)} · ${data.evidences.length} source(s)`
          : undefined
      }
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : error ? (
        <InlineAlert tone="danger" code={error.code} message={error.message} />
      ) : data ? (
        <div className="space-y-6">
          <div className="space-y-2 pb-6 border-b border-border">
            <div className="flex items-center justify-between gap-2">
              <EvidenceLabel state={data.claim.state} />
              <span className="text-[12px] font-mono text-text-3 tabular-nums">
                {data.claim.confidence.toFixed(2)}
              </span>
            </div>
            <p className="text-[15px] leading-6 text-text">{data.claim.text}</p>
          </div>

          <div className="space-y-4">
            <h3 className="text-[12px] leading-4 font-medium uppercase tracking-[0.06em] text-text-3">
              Sources ({data.evidences.length})
            </h3>
            {data.evidences.length === 0 ? (
              <EmptyState
                icon={<FileSearch className="w-5 h-5" strokeWidth={1.75} />}
                description="No evidence records are attached to this claim."
              />
            ) : (
              <div className="divide-y divide-border">
                {data.evidences.map((ev) => {
                  const src = ev.source ?? ev.record?.source ?? null;
                  return (
                    <div key={ev.id} className="py-4 first:pt-0 space-y-2.5">
                      {src ? (
                        <div className="space-y-1">
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[13px] leading-5 font-medium text-accent hover:underline inline-flex items-center gap-1.5 break-all"
                          >
                            <span>{src.title || src.url}</span>
                            <ExternalLink
                              className="w-3.5 h-3.5 shrink-0"
                              strokeWidth={1.75}
                            />
                          </a>
                          <div className="text-[12px] leading-4 font-mono text-text-3">
                            {src.publisher ? `${src.publisher} · ` : ""}
                            {new Date(src.retrievedAt).toLocaleString()}
                          </div>
                        </div>
                      ) : null}
                      {ev.quote ? (
                        <blockquote className="border-l-2 border-border-strong pl-3 text-[13px] leading-5 text-text-2">
                          {ev.quote}
                        </blockquote>
                      ) : null}
                      {ev.record ? (
                        <pre className="bg-surface-2 p-3 rounded-md text-[12px] leading-5 font-mono text-text-2 overflow-x-auto">
                          {JSON.stringify(ev.record.data, null, 2)}
                        </pre>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}
