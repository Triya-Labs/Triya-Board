import { listSheets } from "../../src/core/sheets.ts";
import { expect, test } from "../e2e/fixtures.ts";
import { compareInk, comparePages, decodePng } from "./compare.ts";
import type { MadePdf, SceneChange } from "./harness.ts";
import { elementBoxes, makePdf, openScene, sheetPictures } from "./harness.ts";
import { SCENES } from "./scenes.ts";
import { findLine, pdfTextItems } from "./text.ts";
import {
  MAX_DIFFERING_SHARE,
  MAX_INK_DIFFERENCE,
  MAX_REGION_SHARE,
  MAX_TEXT_OFFSET_PT,
  MIN_INK,
} from "./thresholds.ts";

/**
 * The fidelity suite checked against itself (docs/TESTING.md): a suite that passes is only
 * worth something if it fails when the PDF is wrong. Here the PDF of a small engineering sketch
 * is compared with the canvas's picture of a board that differs from it in one thing. Each of
 * these differences is a defect a PDF engine could have, and each must fail the thresholds the
 * corpus is held to.
 *
 * What the limits do not see is written down in docs/TESTING.md: a difference in a few pixels
 * only, such as the dash pattern of one thin line.
 */
const SKETCH = "title-strip-none";
const id = (part: string) => `${SKETCH}-${part}`;

interface Verdict {
  /** The share of differing pixels and the largest patch of them are within their limits. */
  readonly pixelsPass: boolean;
  /** Where each element is, as much is drawn in the PDF as on the canvas. */
  readonly inkPasses: boolean;
  /** Every line of text is in the PDF as text, where the canvas has it. */
  readonly textPasses: boolean;
}

test.describe("the fidelity suite notices a wrong PDF", () => {
  test.describe.configure({ mode: "default" });

  let verdict: (change?: SceneChange) => Promise<Verdict>;
  /** What the last verdict measured, for the message of a failing test. */
  let measured = "";

  test.beforeEach(async ({ page }) => {
    const scene = SCENES.find((candidate) => candidate.name === SKETCH);
    if (!scene) throw new Error("The sketch is not in the corpus");
    await openScene(page, scene);
    const pdf: MadePdf = await makePdf(page, scene.name);
    const [sheet] = listSheets(pdf.elements);
    if (!sheet) throw new Error("The sketch has no sheet");
    const [items = []] = await pdfTextItems(pdf.bytes);
    verdict = async (change = {}) => {
      const pictures = await sheetPictures(page, pdf, sheet, 1, change);
      const onCanvas = decodePng(pictures.canvas);
      const inPdf = decodePng(pictures.pdf);
      const difference = comparePages(onCanvas, inPdf);
      const ink = compareInk(onCanvas, inPdf, elementBoxes(pdf, sheet), MIN_INK);
      const findings = pictures.lines.map((line) => findLine(line, items));
      measured = JSON.stringify({
        differing: difference.share,
        region: difference.regionShare,
        ink: ink
          .filter((finding) => finding.difference > 0)
          .map((finding) => [finding.elementId, Number(finding.difference.toFixed(3))]),
        text: findings
          .filter((finding) => !finding.ok || (finding.offsetPt ?? 0) > MAX_TEXT_OFFSET_PT)
          .map((finding) => [finding.line, finding.offsetPt]),
      });
      return {
        pixelsPass:
          difference.share <= MAX_DIFFERING_SHARE && difference.regionShare <= MAX_REGION_SHARE,
        inkPasses: ink.every((finding) => finding.difference <= MAX_INK_DIFFERENCE),
        textPasses: findings.every(
          (finding) => finding.ok && (finding.offsetPt ?? 0) <= MAX_TEXT_OFFSET_PT,
        ),
      };
    };
  });

  test("the unchanged board passes: the checks below fail for their one difference only", async () => {
    expect(await verdict()).toEqual({ pixelsPass: true, inkPasses: true, textPasses: true });
  });

  const drawingDefects: [name: string, change: SceneChange][] = [
    ["a shape that is missing", { omit: [id("2")] }],
    ["an arrow that is missing", { omit: [id("5")] }],
    ["a thin dashed line that is missing", { omit: [id("6")] }],
    ["a shape drawn 3 points beside its place", { patch: { [id("3")]: { x: 824 } } }],
    ["a shape in another colour", { patch: { [id("2")]: { strokeColor: "#e03131" } } }],
    ["a shape without its fill", { patch: { [id("3")]: { backgroundColor: "transparent" } } }],
    ["a shape without its hatching", { patch: { [id("1")]: { backgroundColor: "transparent" } } }],
    ["a line of twice the width", { patch: { [id("2")]: { strokeWidth: 4 } } }],
    ["text that is missing", { omit: [id("8")] }],
  ];
  for (const [name, change] of drawingDefects) {
    test(`the drawing: ${name}`, async () => {
      const { pixelsPass, inkPasses } = await verdict(change);
      expect(pixelsPass && inkPasses, `${name}: ${measured}`).toBe(false);
    });
  }

  // Text at another size (26 px for 20) moves its line: the text check sees it by far, about
  // 6 pt against 0.5. The amount drawn where it stands changes by about the ink limit only:
  // 33 % against 30 % in Chromium on the development machine, under 30 % on GitHub's runner.
  // Shubham decided on 2026-12-06 that this defect rests on the text check (D-031).
  test("the drawing: text at another size", async () => {
    const result = await verdict({ patch: { [id("7")]: { fontSize: 26 } } });
    expect(result.textPasses, `text at another size: ${measured}`).toBe(false);
  });

  const textDefects: [name: string, change: SceneChange][] = [
    ["a line of text 1 point beside its place", { patch: { [id("7")]: { x: 180 + 4 / 3 } } }],
    ["a line of text 1 point below its place", { patch: { [id("7")]: { y: 470 + 4 / 3 } } }],
    [
      "text with one character wrong",
      { patch: { [id("7")]: { text: "1 208", originalText: "1 208" } } },
    ],
    [
      "text with a line break in another place",
      { patch: { [id("label-1")]: { text: "T-100 Buffer\ntank" } } },
    ],
  ];
  for (const [name, change] of textDefects) {
    test(`text: ${name}`, async () => {
      expect((await verdict(change)).textPasses, `${name}: ${measured}`).toBe(false);
    });
  }
});
