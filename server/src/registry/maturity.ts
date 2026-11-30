import fs from "node:fs";
import path from "node:path";
import type { ApiSpec, Maturity } from "./types.js";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export interface MaturitySignals {
  hasLiveFixture: boolean;
  lastSmokeAt?: Date | null;
  usedByPlaybook?: boolean;
  totalCalls?: number;
  successRate?: number;
  hasBreakerAndFallback?: boolean;
  now?: Date;
}

const FIXTURE_ALIASES: Record<string, string> = {
  "wayback.cdx": "wayback-cdx.json",
  "dns.lookup": "dns.json",
};

export function hasLiveFixtureForSpec(
  id: string,
  fixturesLiveDir = path.resolve(import.meta.dirname, "../../test/fixtures/live"),
): boolean {
  const exact = path.join(fixturesLiveDir, `${id}.json`);
  if (fs.existsSync(exact)) return true;
  const alias = FIXTURE_ALIASES[id];
  if (alias && fs.existsSync(path.join(fixturesLiveDir, alias))) return true;
  return false;
}

export function computeMaturity(
  spec: ApiSpec<unknown, unknown>,
  signals: MaturitySignals,
): Maturity {
  if (!spec.inScope) {
    return "DISCOVERED";
  }

  // DOCUMENTED: endpoint, docsUrl, checkedAt present
  if (!spec.endpoint || !spec.docsUrl || !spec.checkedAt) {
    return "DISCOVERED";
  }

  // IMPLEMENTED: sampleInput validates against input schema
  const inputOk = spec.input.safeParse(spec.sampleInput).success;
  if (!inputOk || typeof spec.normalize !== "function") {
    return "DOCUMENTED";
  }

  // TESTED: live fixture exists
  if (!signals.hasLiveFixture) {
    return "IMPLEMENTED";
  }

  // LIVE_VERIFIED: smoke call within 24h
  const nowMs = (signals.now ?? new Date()).getTime();
  const smokeOk =
    signals.lastSmokeAt !== null &&
    signals.lastSmokeAt !== undefined &&
    nowMs - signals.lastSmokeAt.getTime() <= TWENTY_FOUR_HOURS_MS;

  if (!smokeOk) {
    return "TESTED";
  }

  // PRODUCTION_READY: LIVE_VERIFIED + playbook + >=10 calls + >=90% success + breaker & fallback
  const prodOk =
    Boolean(signals.usedByPlaybook) &&
    (signals.totalCalls ?? 0) >= 10 &&
    (signals.successRate ?? 0) >= 0.9 &&
    Boolean(signals.hasBreakerAndFallback);

  return prodOk ? "PRODUCTION_READY" : "LIVE_VERIFIED";
}
