import { ExternalLink, FileSearch } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Drawer,
  EmptyState,
  EvidenceLabel,
  InlineAlert,
  Skeleton,
} from "../../components/ui";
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
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );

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
            ? { code: err.code, message: err.message }
            : { message: "Couldn't load relationship evidence." },
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [relationshipId]);

  return (
    <Drawer
      open={Boolean(relationshipId)}
      onClose={onClose}
      title="Evidence Replay"
      subtitle={
        data
          ? `${data.relationship.companyDomain} → ${data.relationship.providerName}`
          : undefined
      }
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : error ? (
        <InlineAlert tone="danger" code={error.code} message={error.message} />
      ) : data ? (
        <div className="space-y-6">
          <div className="space-y-2 pb-6 border-b border-border">
            <div className="flex items-center justify-between gap-2">
              <EvidenceLabel state={data.relationship.class} />
              <span className="text-[12px] font-mono text-text-3 tabular-nums">
                {data.relationship.confidence.toFixed(2)}
              </span>
            </div>
            <div className="text-[15px] leading-6 font-medium text-text">
              {data.relationship.companyDomain} → {data.relationship.providerName}
            </div>
            <div className="text-[12px] font-mono text-text-3">
              Rule: {data.relationship.ruleUsed}
            </div>
            <p className="text-[13px] leading-5 text-text-2">
              {data.relationship.explanation}
            </p>
          </div>

          <div className="space-y-4">
            <h3 className="text-[12px] leading-4 font-medium uppercase tracking-[0.06em] text-text-3">
              Evidence items ({data.evidences.length})
            </h3>
            {data.evidences.length === 0 ? (
              <EmptyState
                icon={<FileSearch className="w-5 h-5" strokeWidth={1.75} />}
                description="No evidence items attached."
              />
            ) : (
              <div className="divide-y divide-border">
                {data.evidences.map((ev) => (
                  <div key={ev.id} className="py-4 first:pt-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[12px] text-text-2">
                        {ev.method}
                      </span>
                      {ev.isArchived ? (
                        <span className="text-[12px] font-mono text-warning">
                          archived
                        </span>
                      ) : null}
                    </div>
                    <a
                      href={ev.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[12px] font-mono text-accent hover:underline inline-flex items-center gap-1 break-all"
                    >
                      <span>{ev.sourceUrl}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    </a>
                    <div className="text-[12px] font-mono text-text-3">
                      {new Date(ev.capturedAt).toLocaleString()}
                    </div>
                    {ev.excerpt ? (
                      <pre className="bg-surface-2 p-3 rounded-md text-[12px] leading-5 font-mono text-text-2 whitespace-pre-wrap break-all">
                        {ev.excerpt}
                      </pre>
                    ) : null}
                    {ev.screenshotArtifactId ? (
                      <img
                        src={`${API_BASE_URL}/api/artifacts/${ev.screenshotArtifactId}`}
                        alt="Page screenshot"
                        className="rounded-md max-h-40 w-full object-cover"
                      />
                    ) : null}
                    <div className="text-[12px] font-mono text-text-3 space-y-0.5">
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
            )}
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}
