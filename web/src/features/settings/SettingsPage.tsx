import { useEffect, useState } from "react";
import type { IntegrationsResponse } from "@vendorgraph/shared";
import { ErrorBanner, Skeleton, StateBadge } from "../../components/ui";
import { api, ApiClientError } from "../../lib/api";

export function SettingsPage() {
  const [data, setData] = useState<IntegrationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );

  useEffect(() => {
    api
      .getIntegrations()
      .then(setData)
      .catch((err) =>
        setError({
          code: err instanceof ApiClientError ? err.code : undefined,
          message:
            err instanceof Error ? err.message : "Failed to load settings",
        }),
      )
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-base font-semibold text-zinc-100">Settings</h1>
        <p className="text-xs text-zinc-400">
          Configured adapters and runtime defaults. API keys are never exposed to
          the browser.
        </p>
      </div>

      {error ? (
        <ErrorBanner code={error.code} message={error.message} />
      ) : null}

      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : data ? (
        <div className="border border-zinc-800 rounded overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-900/60 border-b border-zinc-800 text-zinc-400 font-mono text-[11px]">
              <tr>
                <th className="px-3 py-2">Adapter</th>
                <th className="px-3 py-2">Enabled</th>
                <th className="px-3 py-2">Configured</th>
                <th className="px-3 py-2">Credits / call</th>
                <th className="px-3 py-2">Last error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {data.adapters.map((a) => (
                <tr key={a.name}>
                  <td className="px-3 py-2 font-mono text-zinc-100">
                    {a.name}
                  </td>
                  <td className="px-3 py-2">
                    <StateBadge state={a.enabled ? "OBSERVED" : "UNVERIFIED"} />
                  </td>
                  <td className="px-3 py-2 font-mono text-zinc-300">
                    {a.configured ? "yes" : "no"}
                  </td>
                  <td className="px-3 py-2 font-mono text-zinc-400">
                    {String(a.creditsPerCall)}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-red-400">
                    {a.lastError ? `${a.lastError.code}: ${a.lastError.message}` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
