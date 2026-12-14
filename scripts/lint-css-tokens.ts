/**
 * Fails when a stylesheet other than src/ui/tokens.css writes a look value: a colour, a font
 * family or a px border radius (UI-1, REDESIGN.md §5.1). Part of `npm run lint`. The rule itself
 * is in scripts/cssTokens.ts.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkCss } from "./cssTokens.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const TOKENS = "src/ui/tokens.css";

function* stylesheets(dir: string): Generator<string> {
  for (const entry of readdirSync(`${root}${dir}`, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) yield* stylesheets(path);
    else if (entry.name.endsWith(".css")) yield path;
  }
}

let fileCount = 0;
const problems: string[] = [];
for (const file of stylesheets("src")) {
  if (file === TOKENS) continue;
  fileCount += 1;
  for (const v of checkCss(readFileSync(`${root}${file}`, "utf8"))) {
    problems.push(`${file}:${v.line}  ${v.property}: ${v.value}  (${v.reason})`);
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  console.error(
    `\n${problems.length} look value(s) outside ${TOKENS}. Use a token from that file, or add one there.`,
  );
  process.exit(1);
}
console.log(`CSS tokens: ${fileCount} stylesheets checked, no look values outside ${TOKENS}.`);
