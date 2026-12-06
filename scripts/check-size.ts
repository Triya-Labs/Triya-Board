/**
 * Size budget for the app shell (PERF-1, ARCHITECTURE §12).
 *
 * The shell is what every screen needs before it can show anything: the entry script, the
 * chunks dist/index.html preloads unconditionally, and their styles. Excalidraw and every heavy
 * engine must stay out of it, in chunks that are fetched only when needed. So this number only
 * grows when shell code grows, or when a lazy boundary breaks.
 *
 * (index.html also hints the canvas chunk, behind a media query that excludes phones. That is
 * the editor's own cost and is reported here for information only.)
 *
 * Part of `npm run check`. Run after `npm run build`.
 */
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

/** Gzipped bytes allowed for the shell's scripts and styles. */
const SHELL_JS_BUDGET_GZIP = 85 * 1024;
const SHELL_CSS_BUDGET_GZIP = 4 * 1024;

const dist = new URL("../dist/", import.meta.url);
const indexHtml = new URL("index.html", dist);
if (!existsSync(indexHtml)) {
  console.error('dist/index.html not found. Run "npm run build" first.');
  process.exit(1);
}

interface Tag {
  readonly name: string;
  readonly attrs: Record<string, string>;
}

function tags(html: string): Tag[] {
  return [...html.matchAll(/<(script|link)\b([^>]*)>/g)].map((match) => ({
    name: match[1] ?? "",
    attrs: Object.fromEntries(
      [...(match[2] ?? "").matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map((attr) => [
        attr[1] ?? "",
        attr[2] ?? "",
      ]),
    ),
  }));
}

const all = tags(readFileSync(indexHtml, "utf8"));
const isScript = (tag: Tag) =>
  (tag.name === "script" && tag.attrs.src !== undefined) ||
  (tag.name === "link" && tag.attrs.rel === "modulepreload");
const isStyle = (tag: Tag) =>
  tag.name === "link" &&
  (tag.attrs.rel === "stylesheet" || (tag.attrs.rel === "preload" && tag.attrs.as === "style"));
const url = (tag: Tag) => tag.attrs.src ?? tag.attrs.href ?? "";
const conditional = (tag: Tag) => tag.attrs.media !== undefined;

const shellScripts = all.filter((tag) => isScript(tag) && !conditional(tag)).map(url);
const shellStyles = all.filter((tag) => isStyle(tag) && !conditional(tag)).map(url);
const editorFiles = all
  .filter((tag) => (isScript(tag) || isStyle(tag)) && conditional(tag))
  .map(url);

function gzipSize(path: string): number {
  return gzipSync(readFileSync(new URL(path.replace(/^\//, ""), dist))).length;
}
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} kB`;
const total = (files: string[]) => files.reduce((sum, file) => sum + gzipSize(file), 0);

function report(label: string, files: string[], budget: number): boolean {
  const size = total(files);
  const ok = size <= budget;
  console.log(`${ok ? "ok  " : "FAIL"} shell ${label}: ${kb(size)} gzip of ${kb(budget)} budget`);
  for (const file of files) console.log(`       ${file}  ${kb(gzipSize(file))}`);
  return ok;
}

if (shellScripts.length === 0) {
  console.error("No entry script found in dist/index.html.");
  process.exit(1);
}

// The lazy boundary: the canvas must never be loaded unconditionally.
const leaked = [...shellScripts, ...shellStyles].filter((file) => /excalidraw/i.test(file));
if (leaked.length > 0) {
  console.error(`FAIL Excalidraw is part of the app shell: ${leaked.join(", ")}`);
  process.exit(1);
}

// pdf.js (export preview, PDF insert) is loaded only when a dialog needs it (IN-1, PERF-1): not
// by the shell, and not by the chunks hinted for the editor either.
const pdfjsLeaked = [...shellScripts, ...editorFiles].filter(
  (file) =>
    file.endsWith(".js") &&
    readFileSync(new URL(file.replace(/^\//, ""), dist), "utf8").includes("GlobalWorkerOptions"),
);
if (pdfjsLeaked.length > 0) {
  console.error(
    `FAIL pdf.js is loaded with the app shell or the editor: ${pdfjsLeaked.join(", ")}`,
  );
  process.exit(1);
}

// The zip library (fflate, for export and import, and inside jsPDF) is loaded only when an export,
// an import or a PDF needs it (EXP-2, PERF-1).
const zipLeaked = [...shellScripts, ...editorFiles].filter(
  (file) =>
    file.endsWith(".js") &&
    readFileSync(new URL(file.replace(/^\//, ""), dist), "utf8").includes("invalid zip data"),
);
if (zipLeaked.length > 0) {
  console.error(
    `FAIL the zip library is loaded with the app shell or the editor: ${zipLeaked.join(", ")}`,
  );
  process.exit(1);
}

const jsOk = report("JS", shellScripts, SHELL_JS_BUDGET_GZIP);
const cssOk = report("CSS", shellStyles, SHELL_CSS_BUDGET_GZIP);
console.log(
  `info editor (canvas) chunks hinted for non-phone viewports: ${kb(total(editorFiles))} gzip`,
);

if (!jsOk || !cssOk) {
  console.error(
    "\nThe app shell is over budget. Move the new code behind a dynamic import, or, if the" +
      " growth is deliberate, raise the budget in scripts/check-size.ts with a DECISIONS.md entry.",
  );
  process.exit(1);
}
