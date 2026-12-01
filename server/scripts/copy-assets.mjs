// Copy non-TypeScript files (JSON data) from src/ to dist/ after `tsc`,
// because tsc only emits .js files. Needed for the compiled server on Render.
import { cpSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
cpSync(`${root}src`, `${root}dist`, {
  recursive: true,
  filter: (from) => !from.includes("generated") && (!/\.[a-z]+$/i.test(from) || from.endsWith(".json")),
});
