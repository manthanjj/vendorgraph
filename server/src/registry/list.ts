import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { getPrisma } from "../db/prisma.js";
import { MODE_LIMITS } from "../engine/modes.js";
import { PLAYBOOKS } from "../engine/playbooks/index.js";
import { listSpecs } from "./index.js";
import { computeMaturity, hasLiveFixtureForSpec } from "./maturity.js";
import type { Maturity } from "./types.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");
const APIS_DIR = path.resolve(import.meta.dirname, "apis");
const OUTPUT_PATH = path.join(REPO_ROOT, "docs/MENTOR-NOTES.md");

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

function findSpecFileMap(): Map<string, string> {
  const map = new Map<string, string>();
  for (const file of collectTsFiles(APIS_DIR)) {
    const text = fs.readFileSync(file, "utf8");
    const m = text.match(/id:\s*["']([^"']+)["']/);
    if (m?.[1]) {
      map.set(m[1], path.relative(REPO_ROOT, file));
    }
  }
  return map;
}

function findLine(relPath: string, pattern: RegExp): string {
  const abs = path.join(REPO_ROOT, relPath);
  const lines = fs.readFileSync(abs, "utf8").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line && pattern.test(line)) {
      return `${relPath}:${i + 1}`;
    }
  }
  return relPath;
}

async function main() {
  const specs = listSpecs();
  const fileMap = findSpecFileMap();
  const usedInPlaybooks = new Set(
    PLAYBOOKS.flatMap((p) => p.capabilities),
  );

  // Query DB for IntegrationState + ApiRequest counts
  let dbReachable = true;
  let dbError: string | null = null;
  const dbStateMap = new Map<
    string,
    { maturity: Maturity; lastSmokeAt: Date | null }
  >();
  const dbMaturityCounts: Record<Maturity, number> = {
    DISCOVERED: 0,
    DOCUMENTED: 0,
    IMPLEMENTED: 0,
    TESTED: 0,
    LIVE_VERIFIED: 0,
    PRODUCTION_READY: 0,
  };
  const computedMaturityCounts: Record<Maturity, number> = {
    DISCOVERED: 0,
    DOCUMENTED: 0,
    IMPLEMENTED: 0,
    TESTED: 0,
    LIVE_VERIFIED: 0,
    PRODUCTION_READY: 0,
  };

  const callStats = new Map<string, { total: number; ok: number }>();

  try {
    const prisma = getPrisma();
    const [states, grouped] = await Promise.all([
      prisma.integrationState.findMany(),
      prisma.apiRequest.groupBy({
        by: ["registryId", "ok"],
        where: { registryId: { not: null } },
        _count: { _all: true },
      }),
    ]);

    for (const st of states) {
      const mat = st.maturity as Maturity;
      dbStateMap.set(st.registryId, {
        maturity: mat,
        lastSmokeAt: st.lastSmokeAt,
      });
      if (mat in dbMaturityCounts) {
        dbMaturityCounts[mat]++;
      }
    }

    for (const row of grouped) {
      if (!row.registryId) continue;
      const cur = callStats.get(row.registryId) ?? { total: 0, ok: 0 };
      cur.total += row._count._all;
      if (row.ok) cur.ok += row._count._all;
      callStats.set(row.registryId, cur);
    }
  } catch (err) {
    dbReachable = false;
    dbError = err instanceof Error ? err.message : String(err);
  }

  const rows = specs.map((spec) => {
    const sampleCredits = spec.creditCost(spec.sampleInput);
    const verified = !spec.creditCostUnverified;
    const dbState = dbStateMap.get(spec.id);
    const stats = callStats.get(spec.id);
    const computedMaturity = computeMaturity(spec, {
      hasLiveFixture: hasLiveFixtureForSpec(spec.id),
      lastSmokeAt: dbState?.lastSmokeAt ?? null,
      usedByPlaybook: spec.capabilities.some((c) => usedInPlaybooks.has(c)),
      totalCalls: stats?.total ?? 0,
      successRate:
        stats && stats.total > 0 ? stats.ok / stats.total : undefined,
      hasBreakerAndFallback:
        (spec.fallbacks?.length ?? 0) > 0,
    });
    computedMaturityCounts[computedMaturity]++;

    const maturity = dbState?.maturity ?? computedMaturity;
    const fallbacks = spec.fallbacks?.length ? spec.fallbacks.join(", ") : "-";
    const filePath = fileMap.get(spec.id) ?? "-";

    return {
      id: spec.id,
      name: spec.name,
      category: spec.category,
      endpoint: spec.endpoint,
      credits: String(sampleCredits),
      verified: verified ? "yes" : "UNVERIFIED",
      maturity,
      fallbacks,
      filePath,
    };
  });

  // Print table to stdout
  console.table(rows);

  // Locate executor mechanisms dynamically
  const locations = {
    budget: [
      findLine("server/src/executor/budget.ts", /export class SessionBudget/),
      findLine("server/src/executor/executor.ts", /budget\??\.reserve/),
    ],
    cache: [
      findLine("server/src/executor/executor.ts", /private readonly cache = new Map/),
      findLine("server/src/executor/executor.ts", /this\.cacheStore\.get/),
      findLine("server/src/executor/stores.ts", /export class PrismaCacheStore/),
    ],
    breaker: [
      findLine("server/src/executor/circuit-breaker.ts", /export class CircuitBreakerRegistry/),
      findLine("server/src/executor/executor.ts", /this\.breaker\.canExecute/),
    ],
    fallback: [
      findLine("server/src/executor/executor.ts", /executeWithFallback/),
      findLine("server/src/executor/executor.ts", /primary\.fallbacks/),
    ],
  };

  const mdLines: string[] = [
    "# Mentor Notes (Generated)",
    "",
    `> Generated by \`npm run registry:list\` at ${new Date().toISOString()}. Do not edit by hand.`,
    "",
    `## 1. Registered API Specs (${rows.length})`,
    "",
    "| ID | Name | Category | Endpoint | Credits (sample) | Verified? | Maturity | Fallbacks | File Path |",
    "|---|---|---|---|---:|---|---|---|---|",
    ...rows.map(
      (r) =>
        `| \`${r.id}\` | ${r.name} | \`${r.category}\` | \`${r.endpoint}\` | ${r.credits} | ${r.verified} | \`${r.maturity}\` | ${r.fallbacks} | \`${r.filePath}\` |`,
    ),
    "",
    "## 2. Mode Limits (`server/src/engine/modes.ts`)",
    "",
    "| Mode | Rounds | Max Calls | Credits | Wall Time (ms) | Max Tokens |",
    "|---|---:|---:|---:|---:|---:|",
    ...Object.entries(MODE_LIMITS).map(
      ([mode, l]) =>
        `| \`${mode}\` | ${l.rounds} | ${l.maxCalls} | ${l.credits} | ${l.wallTimeMs} | ${l.maxTokens} |`,
    ),
    "",
    "## 3. Executor Architecture Locations",
    "",
    `- **Budget**: \`${locations.budget.join("`, `")}\``,
    `- **Cache (24h memory + Postgres)**: \`${locations.cache.join("`, `")}\``,
    `- **Circuit Breaker**: \`${locations.breaker.join("`, `")}\``,
    `- **Fallback**: \`${locations.fallback.join("`, `")}\``,
    "",
    "## 4. Current Maturity Counts",
    "",
  ];

  if (dbReachable) {
    mdLines.push(
      `Source: PostgreSQL \`IntegrationState\` table (${dbStateMap.size} rows) + computed gate fallback:`,
      "",
      "| Maturity | DB (`IntegrationState`) | Computed from Code/Fixtures |",
      "|---|---:|---:|",
      ...Object.keys(dbMaturityCounts).map(
        (m) =>
          `| \`${m}\` | ${dbMaturityCounts[m as Maturity]} | ${computedMaturityCounts[m as Maturity]} |`,
      ),
    );
  } else {
    mdLines.push(
      `Database unreachable during generation (\`${dbError ?? "unknown error"}\`). Computed gate counts from code & local fixtures:`,
      "",
      "| Maturity | Computed from Code/Fixtures |",
      "|---|---:|",
      ...Object.keys(computedMaturityCounts).map(
        (m) => `| \`${m}\` | ${computedMaturityCounts[m as Maturity]} |`,
      ),
    );
  }

  mdLines.push("");
  fs.writeFileSync(OUTPUT_PATH, mdLines.join("\n"));
  console.log(`\nWrote ${path.relative(REPO_ROOT, OUTPUT_PATH)} (${rows.length} specs).`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
