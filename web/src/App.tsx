import { useEffect, useState } from "react";
import { HealthResponseSchema } from "@vendorgraph/shared";

type HealthState =
  | { kind: "loading" }
  | { kind: "ok"; status: string }
  | { kind: "error"; message: string };

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";

export function App() {
  const [health, setHealth] = useState<HealthState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/health`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          setHealth({
            kind: "error",
            message: `HTTP ${response.status} ${response.statusText}`,
          });
          return;
        }
        const json: unknown = await response.json();
        const parsed = HealthResponseSchema.safeParse(json);
        if (!parsed.success) {
          setHealth({
            kind: "error",
            message: "Invalid health payload",
          });
          return;
        }
        setHealth({ kind: "ok", status: parsed.data.status });
      } catch (err) {
        if (controller.signal.aborted) return;
        setHealth({
          kind: "error",
          message: err instanceof Error ? err.message : "Network error",
        });
      }
    }

    void checkHealth();
    return () => controller.abort();
  }, []);

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
      <div className="border border-zinc-800 bg-zinc-900/50 px-5 py-4 rounded text-sm font-mono">
        <div className="text-zinc-400 text-xs uppercase tracking-wider mb-1">
          VendorGraph API Health
        </div>
        {health.kind === "loading" && (
          <div className="text-zinc-400">Checking {API_BASE_URL}/api/health...</div>
        )}
        {health.kind === "ok" && (
          <div className="text-emerald-400">status: {health.status}</div>
        )}
        {health.kind === "error" && (
          <div className="text-red-400">error: {health.message}</div>
        )}
      </div>
    </main>
  );
}
