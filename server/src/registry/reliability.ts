import fs from "node:fs";
import path from "node:path";
import type { RegistryEndpointDetail } from "@vendorgraph/shared";
import { getPrisma } from "../db/prisma.js";
import { playbooksUsingCapabilities } from "../engine/playbooks/index.js";
import type { Executor } from "../executor/executor.js";
import { listSpecs } from "./index.js";
import { computeMaturity, hasLiveFixtureForSpec } from "./maturity.js";
import type { ApiSpec } from "./types.js";

interface SnapshotReading {
  page: string;
  variant?: string;
  success30d: number | null;
  lastHour?: number | null;
  avgLatencyS?: number | null;
  note?: string;
  sourceUrl: string;
}

interface StatusSnapshotFile {
  readAt: string;
  readings: SnapshotReading[];
}

let cachedSnapshot: StatusSnapshotFile | undefined;

export function loadProviderStatusSnapshot(): StatusSnapshotFile {
  if (cachedSnapshot) return cachedSnapshot;
  const snapPath = path.resolve(
    import.meta.dirname,
    "provider-status.snapshot.json",
  );
  const raw = fs.readFileSync(snapPath, "utf8");
  cachedSnapshot = JSON.parse(raw) as StatusSnapshotFile;
  return cachedSnapshot;
}

function findSnapshotReading(
  spec: ApiSpec<unknown, unknown>,
  snapshot: StatusSnapshotFile,
): RegistryEndpointDetail["reportedByProvider"] {
  if (!spec.statusUrl) return null;
  const match = snapshot.readings.find((r) => r.sourceUrl === spec.statusUrl);
  if (!match) return null;
  return {
    successRate30d: match.success30d,
    lastHourSuccess: match.lastHour ?? null,
    avgLatencyMs:
      typeof match.avgLatencyS === "number"
        ? Math.round(match.avgLatencyS * 1000)
        : null,
    readAt: snapshot.readAt,
    sourceUrl: match.sourceUrl,
    note: match.note,
  };
}

export async function buildEndpointDetails(
  executor: Executor,
): Promise<RegistryEndpointDetail[]> {
  const specs = listSpecs();
  const snapshot = loadProviderStatusSnapshot();

  const stateById = new Map<
    string,
    {
      enabled: boolean;
      lastSuccessAt: Date | null;
      lastFailureAt: Date | null;
      lastSmokeAt: Date | null;
      reviewedBy: string | null;
      notes: string | null;
    }
  >();

  const requestsByRegistryId = new Map<
    string,
    Array<{
      ok: boolean;
      durationMs: number;
      errorType: string | null;
      createdAt: Date;
    }>
  >();

  try {
    const prisma = getPrisma();
    const [states, requests] = await Promise.all([
      prisma.integrationState.findMany(),
      prisma.apiRequest.findMany({
        where: { registryId: { not: null } },
        select: {
          registryId: true,
          ok: true,
          durationMs: true,
          errorType: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 2000,
      }),
    ]);

    for (const st of states) {
      stateById.set(st.registryId, {
        enabled: st.enabled,
        lastSuccessAt: st.lastSuccessAt,
        lastFailureAt: st.lastFailureAt,
        lastSmokeAt: st.lastSmokeAt,
        reviewedBy: st.reviewedBy,
        notes: st.notes,
      });
    }

    for (const req of requests) {
      if (!req.registryId) continue;
      const list = requestsByRegistryId.get(req.registryId) ?? [];
      list.push(req);
      requestsByRegistryId.set(req.registryId, list);
    }
  } catch {
    // Database may not be migrated/connected yet; return empty measured stats without fabricating numbers.
  }

  const nowMs = Date.now();
  const oneDayAgoMs = nowMs - 24 * 60 * 60 * 1000;

  return specs.map((spec) => {
    const dbState = stateById.get(spec.id);
    const reqs = requestsByRegistryId.get(spec.id) ?? [];
    const totalCalls = reqs.length;
    const okCount = reqs.filter((r) => r.ok).length;
    const reqs24h = reqs.filter((r) => r.createdAt.getTime() >= oneDayAgoMs);
    const ok24h = reqs24h.filter((r) => r.ok).length;

    const successRateAllTime = totalCalls > 0 ? okCount / totalCalls : null;
    const successRate24h = reqs24h.length > 0 ? ok24h / reqs24h.length : null;
    const avgLatencyMs =
      totalCalls > 0
        ? Math.round(
            reqs.reduce((sum, r) => sum + r.durationMs, 0) / totalCalls,
          )
        : null;

    let p95LatencyMs: number | null = null;
    if (totalCalls >= 20) {
      const sorted = reqs.map((r) => r.durationMs).sort((a, b) => a - b);
      const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
      p95LatencyMs = sorted[idx] ?? null;
    }

    const errorCounts: Record<string, number> = {};
    for (const r of reqs) {
      if (!r.ok && r.errorType) {
        errorCounts[r.errorType] = (errorCounts[r.errorType] ?? 0) + 1;
      }
    }

    const usedByPlaybooks = playbooksUsingCapabilities(spec.capabilities);
    const hasLiveFixture = hasLiveFixtureForSpec(spec.id);
    const maturity = computeMaturity(spec, {
      hasLiveFixture,
      lastSmokeAt: dbState?.lastSmokeAt,
      usedByPlaybook: usedByPlaybooks.length > 0,
      totalCalls,
      successRate: successRateAllTime ?? undefined,
      hasBreakerAndFallback: Boolean(spec.fallbacks && spec.fallbacks.length > 0),
    });

    return {
      id: spec.id,
      name: spec.name,
      provider: spec.provider,
      category: spec.category,
      capabilities: spec.capabilities,
      description: spec.description,
      docsUrl: spec.docsUrl,
      statusUrl: spec.statusUrl,
      estimatedCredits: spec.creditCost(spec.sampleInput),
      inScope: spec.inScope,
      usedByPlaybooks,
      maturity,
      state: {
        enabled: dbState?.enabled ?? true,
        lastSuccessAt: dbState?.lastSuccessAt?.toISOString() ?? null,
        lastFailureAt: dbState?.lastFailureAt?.toISOString() ?? null,
        lastSmokeAt: dbState?.lastSmokeAt?.toISOString() ?? null,
        reviewedBy: dbState?.reviewedBy ?? null,
        notes: dbState?.notes ?? null,
      },
      reportedByProvider: findSnapshotReading(spec, snapshot),
      measuredByUs: {
        totalCalls,
        successRate24h,
        successRateAllTime,
        avgLatencyMs,
        p95LatencyMs,
        errorCounts,
        notEnoughData: totalCalls < 10,
      },
      breakerState: executor.getBreakerState(spec.id).state,
    };
  });
}
