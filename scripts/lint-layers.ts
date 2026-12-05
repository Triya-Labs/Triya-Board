/**
 * Enforces the dependency rules of ARCHITECTURE §3 over the whole repository.
 * Part of `npm run lint`. The rules themselves are in scripts/layers.ts.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkFile } from "./layers.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const ROOTS = ["src", "tests", "bench", "scripts", "config"];
const SKIP_DIRS = new Set(["node_modules", "dist"]);

function* sourceFiles(dir: string): Generator<string> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = readdirSync(`${root}${dir}`, { withFileTypes: true });
  } catch {
    return; // the folder does not exist yet
  }
  for (const entry of entries) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* sourceFiles(path);
    } else if (/\.(ts|tsx|mts|js|jsx|mjs)$/.test(entry.name)) {
      yield path;
    }
  }
}

let fileCount = 0;
const violations = [];
for (const top of ROOTS) {
  for (const file of sourceFiles(top)) {
    // The rule tests contain forbidden imports on purpose, as strings.
    if (file === "scripts/layers.test.ts") continue;
    fileCount += 1;
    violations.push(...checkFile(file, readFileSync(`${root}${file}`, "utf8")));
  }
}

if (violations.length > 0) {
  for (const v of violations) {
    console.error(`${v.file}:${v.line}  ${v.rule}\n  import "${v.specifier}": ${v.message}`);
  }
  console.error(
    `\n${violations.length} dependency rule violation(s). See docs/ARCHITECTURE.md §3.`,
  );
  process.exit(1);
}
console.log(`Dependency rules: ${fileCount} files checked, no violations.`);
