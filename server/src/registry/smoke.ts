import fs from "node:fs";
import path from "node:path";
import { getExecutor } from "../executor/executor.js";
import { getSpec, listSpecs } from "./index.js";
import type { ApiCategory, ApiSpec } from "./types.js";

function parseArgs(argv: string[]) {
  let category: ApiCategory | undefined;
  let id: string | undefined;
  let yes = false;

  for (const arg of argv) {
    if (arg.startsWith("--category=")) {
      category = arg.slice("--category=".length) as ApiCategory;
    } else if (arg.startsWith("--id=")) {
      id = arg.slice("--id=".length);
    } else if (arg === "--yes") {
      yes = true;
    }
  }
  return { category, id, yes };
}

async function main() {
  const { category, id, yes } = parseArgs(process.argv.slice(2));

  let targets: ApiSpec<unknown, unknown>[] = [];
  if (id) {
    const spec = getSpec(id);
    if (!spec) {
      console.error(`Unknown spec id: ${id}`);
      process.exit(1);
    }
    targets = [spec];
  } else if (category) {
    targets = listSpecs().filter((s) => s.category === category);
  } else {
    targets = listSpecs().filter((s) => s.inScope);
  }

  const totalEstimatedCredits = targets.reduce(
    (sum, s) => sum + s.creditCost(s.sampleInput),
    0,
  );

  console.log(
    `Smoke targets (${targets.length}): ${targets.map((t) => t.id).join(", ")}`,
  );
  console.log(`Total estimated credits: ${totalEstimatedCredits}`);

  if (!yes) {
    console.log("Dry run only. Re-run with --yes to execute live smoke calls.");
    return;
  }

  const fixturesDir = path.resolve(
    import.meta.dirname,
    "../../test/fixtures/live",
  );
  fs.mkdirSync(fixturesDir, { recursive: true });

  const executor = getExecutor();
  for (const spec of targets) {
    const res = await executor.executeSpec(spec, spec.sampleInput, {
      isSmoke: true,
      skipCache: true,
    });
    if (res.ok) {
      const outPath = path.join(fixturesDir, `${spec.id}.json`);
      const serialized = Buffer.isBuffer(res.data)
        ? { type: "binary", bytes: res.data.byteLength }
        : res.data;
      fs.writeFileSync(outPath, JSON.stringify(serialized, null, 2));
      console.log(
        `[PASS] ${spec.id} (${res.meta.durationMs}ms, ${res.meta.credits} credits) -> ${outPath}`,
      );
    } else {
      console.log(
        `[FAIL] ${spec.id}: ${res.error.code} - ${res.error.message}`,
      );
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
