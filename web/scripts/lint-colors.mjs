/* global console */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const SRC_DIR = path.resolve(import.meta.dirname, "../src");
const INDEX_CSS = path.join(SRC_DIR, "index.css");

const PALETTE_RE = /\b(?:zinc|indigo|amber|red|emerald|sky)-[a-z0-9/[\]-]+/g;
const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;

function collectFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const violations = [];
for (const file of collectFiles(SRC_DIR)) {
  if (file === INDEX_CSS) continue;
  const rel = path.relative(path.resolve(SRC_DIR, ".."), file);
  const lines = fs.readFileSync(file, "utf8").split("\n");
  lines.forEach((line, idx) => {
    const paletteMatches = line.match(PALETTE_RE) ?? [];
    const hexMatches = line.match(HEX_RE) ?? [];
    for (const m of [...paletteMatches, ...hexMatches]) {
      violations.push(`${rel}:${idx + 1}: ${m}`);
    }
  });
}

if (violations.length > 0) {
  console.error(
    `lint:colors found ${violations.length} raw colour(s) outside src/index.css:\n` +
      violations.slice(0, 30).join("\n") +
      (violations.length > 30 ? `\n... and ${violations.length - 30} more` : ""),
  );
  process.exit(1);
}

console.log("lint:colors passed: no raw palette classes or hex colours outside src/index.css.");
