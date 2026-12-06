import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { SceneResult } from "./report.ts";
import { REPORT_DIR } from "./report.ts";
import {
  MAX_DIFFERING_SHARE,
  MAX_INK_DIFFERENCE,
  MAX_REGION_SHARE,
  MAX_TEXT_OFFSET_PT,
  PIXEL_THRESHOLD,
  PIXELS_PER_POINT,
} from "./thresholds.ts";

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);
const percent = (share: number) => `${(share * 100).toFixed(3)} %`;

/** Playwright's global teardown: gathers what each scene wrote into one page to read. */
export default function writeIndex(): void {
  if (!existsSync(REPORT_DIR)) return;
  const scenes = readdirSync(REPORT_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => new URL(`${entry.name}/result.json`, REPORT_DIR))
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, "utf8")) as SceneResult)
    .sort((a, b) => a.name.localeCompare(b.name));

  const rows = scenes.flatMap((scene) =>
    scene.pages.map((page) => {
      const pixelsOk =
        page.differingShare <= MAX_DIFFERING_SHARE &&
        page.regionShare <= MAX_REGION_SHARE &&
        page.inkProblems.length === 0;
      const textOk =
        page.textProblems.length === 0 && page.largestTextOffsetPt <= MAX_TEXT_OFFSET_PT;
      const emitters = Object.entries(page.emitters)
        .map(([kind, count]) => `${kind} ${count}`)
        .join(", ");
      const picture = (kind: string) =>
        `<a href="${scene.name}/page-${page.number}-${kind}.png"><img loading="lazy" src="${scene.name}/page-${page.number}-${kind}.png" alt="${kind}"></a>`;
      return `<section class="${pixelsOk && textOk ? "ok" : "bad"}">
<h2>${escapeHtml(scene.name)} · page ${page.number} <small>${escapeHtml(page.paper)}</small></h2>
<p>${escapeHtml(scene.covers)}</p>
<p>Engine <b>${escapeHtml(scene.engine)}</b>, <a href="${scene.name}/${scene.name}.pdf">the PDF</a> (${(scene.bytes / 1024).toFixed(0)} kB, made in ${scene.buildMs} ms). Drawn by: ${escapeHtml(emitters || "—")}.</p>
<p class="${pixelsOk ? "" : "fail"}">Differing pixels ${percent(page.differingShare)} (limit ${percent(MAX_DIFFERING_SHARE)}), largest patch ${percent(page.regionShare)} (limit ${percent(MAX_REGION_SHARE)})${page.regionBox ? ` at ${page.regionBox.x}, ${page.regionBox.y}, ${page.regionBox.width} × ${page.regionBox.height} px` : ""}.</p>
<p class="${textOk ? "" : "fail"}">Text: ${page.textLines} lines, largest offset ${page.largestTextOffsetPt.toFixed(3)} pt (limit ${MAX_TEXT_OFFSET_PT} pt), ${page.textProblems.length} problems.</p>
${page.textProblems.length > 0 ? `<ul>${page.textProblems.map((problem) => `<li>${escapeHtml(problem.elementId)}: ${escapeHtml(JSON.stringify(problem.line))} ${problem.offsetPt === null ? "is not in the PDF as text" : `is ${problem.offsetPt.toFixed(2)} pt off`}${problem.found === null ? "" : ` (found ${escapeHtml(JSON.stringify(problem.found))})`}</li>`).join("")}</ul>` : ""}
<p class="${page.inkProblems.length === 0 ? "" : "fail"}">Amount drawn, element by element: largest difference ${percent(page.largestInkDifference)} (limit ${percent(MAX_INK_DIFFERENCE)}).</p>
${page.inkProblems.length > 0 ? `<ul>${page.inkProblems.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : ""}
${page.pictures.length > 0 ? `<p>Drawn as pictures:</p><ul>${page.pictures.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : ""}
<div class="pictures"><figure>${picture("canvas")}<figcaption>Canvas</figcaption></figure><figure>${picture("pdf")}<figcaption>PDF</figcaption></figure><figure>${picture("difference")}<figcaption>Difference</figcaption></figure></div>
</section>`;
    }),
  );

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Triya Board: PDF fidelity report</title>
<style>
body { font: 15px/1.4 system-ui, sans-serif; margin: 24px; color: #1e1e1e; }
section { border-left: 6px solid #2f9e44; padding: 4px 16px; margin: 0 0 32px; }
section.bad { border-color: #e03131; }
.fail { color: #c92a2a; font-weight: 600; }
.pictures { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
figure { margin: 0; } img { width: 100%; border: 1px solid #ced4da; background: #fff; }
small { font-weight: 400; color: #495057; }
</style></head><body>
<h1>PDF fidelity report</h1>
<p>${scenes.length} scenes, ${rows.length} pages. Each PDF page is drawn by pdf.js at ${PIXELS_PER_POINT} pixels per point and compared with the canvas's own picture of the sheet (pixelmatch, threshold ${PIXEL_THRESHOLD}). In a difference picture red is a differing pixel and yellow one that differs only by anti-aliasing.</p>
${rows.join("\n")}
</body></html>
`;
  writeFileSync(new URL("index.html", REPORT_DIR), html);
}
