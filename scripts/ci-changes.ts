/**
 * Which CI work a change needs (DECISIONS D-045). The `changes` job of ci.yml and deploy.yml pipes
 * the changed paths in, one per line, and gets back two answers for $GITHUB_OUTPUT:
 *
 *   git diff --name-only <base> <head> | node scripts/ci-changes.ts
 *
 *   verify=true|false   lint, type-check, unit tests, build, size budget
 *   e2e=true|false      the browser suites, the PDF fidelity suite, the deploys
 *
 * A change that touches only documentation needs neither. A document that code reads (a test
 * compares docs/DATA-FORMAT.md with the writer, for example) needs `verify`. Anything else needs
 * both. When in doubt the answer is "run everything": an empty or unreadable list, or a path this
 * file does not know, runs the whole suite.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";

export interface Needs {
  readonly verify: boolean;
  readonly e2e: boolean;
}

/** Folders whose files are code, whatever their extension. A README there is code too. */
const CODE_FOLDERS = ["src/", "tests/", "scripts/", "config/", "bench/", "public/"];

/** True for a file that only people read: Markdown outside the code folders, the licence, the
 * issue templates. Workflows, configuration and everything else are code. */
export function isDocumentation(path: string): boolean {
  if (CODE_FOLDERS.some((folder) => path.startsWith(folder))) return false;
  if (path.startsWith(".github/ISSUE_TEMPLATE/")) return true;
  if (path === "LICENSE") return true;
  return path.endsWith(".md");
}

/** True when code names the file in a string, as `"…/DATA-FORMAT.md"` or `"NOTICES.md"`. */
export function isReadByCode(path: string, codeTexts: readonly string[]): boolean {
  const name = basename(path).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const quoted = new RegExp(`["'\`/]${name}["'\`]`);
  return codeTexts.some((text) => quoted.test(text));
}

export function needsFor(changed: readonly string[], codeTexts: readonly string[]): Needs {
  const paths = changed.map((path) => path.trim()).filter((path) => path !== "");
  if (paths.length === 0) return { verify: true, e2e: true };
  if (!paths.every(isDocumentation)) return { verify: true, e2e: true };
  const verify = paths.some((path) => isReadByCode(path, codeTexts));
  return { verify, e2e: false };
}

/** This file and its test name documents only as examples, so they are not searched. */
const NOT_SEARCHED = ["scripts/ci-changes.ts", "scripts/ci-changes.test.ts"];

/** The text of every TypeScript and JavaScript file under the code folders and at the top level. */
export function codeTexts(root: URL): string[] {
  const rootPath = fileURLToPath(root);
  const texts: string[] = [];
  const isCode = (name: string) => /\.(c|m)?(ts|tsx|js|jsx)$/.test(name);
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const full = `${dir}/${name}`;
      if (statSync(full).isDirectory()) walk(full);
      else if (isCode(name) && !NOT_SEARCHED.some((path) => full.endsWith(`/${path}`))) {
        texts.push(readFileSync(full, "utf8"));
      }
    }
  };
  for (const folder of CODE_FOLDERS) {
    const dir = `${rootPath}${folder.slice(0, -1)}`;
    try {
      if (statSync(dir).isDirectory()) walk(dir);
    } catch {
      // A folder this checkout does not have.
    }
  }
  for (const name of readdirSync(rootPath)) {
    if (isCode(name)) texts.push(readFileSync(`${rootPath}${name}`, "utf8"));
  }
  return texts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const changed = readFileSync(0, "utf8").split("\n");
  const needs = needsFor(changed, codeTexts(new URL("../", import.meta.url)));
  process.stdout.write(`verify=${needs.verify}\ne2e=${needs.e2e}\n`);
}
