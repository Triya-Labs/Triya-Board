import { listSheets } from "../../src/core/sheets.ts";
import { expect, test } from "../e2e/fixtures.ts";
import { compareInk, comparePages, decodePng } from "./compare.ts";
import { elementBoxes, makePdf, openScene, sheetPictures } from "./harness.ts";
import type { PageResult } from "./report.ts";
import { writeScene } from "./report.ts";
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
 * The scenes in which something is drawn as a picture, and why. Everywhere else every shape is
 * vector shapes, every text is text and every picture is its own file: an element that falls
 * back to a picture without being listed here fails the suite.
 */
const PICTURES: Readonly<Record<string, readonly RegExp[]>> = {
  "other-scripts": [/^text: no bundled font has/, /^text: the text has marks or a direction/],
  images: [
    /^image: a PDF cannot hold a picture of the kind image\/svg\+xml/,
    /^image: the picture has rounded corners/,
  ],
  "opacity-rotation": [/^arrow: a half-clear arrow with a label is blended as a whole/],
};

/**
 * The PDF fidelity suite (OUT-1, OUT-5; docs/TESTING.md): every scene of the corpus is opened
 * in the app as a board, its PDF is made by the app's engine, and each page of the PDF, as
 * pdf.js draws it, is compared with the canvas's own picture of the sheet. Every line of text
 * must be in the PDF as text, where the canvas has it.
 */
test.describe("PDF fidelity", () => {
  for (const scene of SCENES) {
    test(`${scene.name}: ${scene.covers}`, async ({ page }) => {
      await openScene(page, scene);
      const pdf = await makePdf(page, scene.name);
      const sheets = listSheets(pdf.elements);
      expect(pdf.pages.map((made) => made.sheetId)).toEqual(sheets.map((sheet) => sheet.id));
      expect(sheets).toHaveLength(scene.sheets.length);
      const pdfText = await pdfTextItems(pdf.bytes);

      const results: PageResult[] = [];
      const reportPictures: { page: number; canvas: Buffer; pdf: Buffer; difference: Buffer }[] =
        [];
      for (const [index, sheet] of sheets.entries()) {
        const pictures = await sheetPictures(page, pdf, sheet, index + 1);
        const onCanvas = decodePng(pictures.canvas);
        const inPdf = decodePng(pictures.pdf);
        const difference = comparePages(onCanvas, inPdf);
        const ink = compareInk(onCanvas, inPdf, elementBoxes(pdf, sheet), MIN_INK);
        reportPictures.push({
          page: index + 1,
          canvas: pictures.canvas,
          pdf: pictures.pdf,
          difference: difference.picture,
        });
        const findings = pictures.lines.map((line) => findLine(line, pdfText[index] ?? []));
        const drawn = pdf.pages[index]?.drawn ?? [];
        const emitters: Record<string, number> = {};
        for (const element of drawn) {
          emitters[element.emitter] = (emitters[element.emitter] ?? 0) + 1;
        }
        results.push({
          number: index + 1,
          paper: `${sheet.label}, sheet scale ${Number(sheet.scale.toFixed(2))}`,
          differingShare: difference.share,
          regionShare: difference.regionShare,
          regionBox: difference.regionBox,
          textLines: pictures.lines.length,
          textProblems: findings
            .filter((finding) => !finding.ok || (finding.offsetPt ?? 0) > MAX_TEXT_OFFSET_PT)
            .map(({ elementId, line, offsetPt, found }) => ({ elementId, line, offsetPt, found })),
          largestTextOffsetPt: Math.max(0, ...findings.map((finding) => finding.offsetPt ?? 0)),
          emitters,
          largestInkDifference: Math.max(0, ...ink.map((finding) => finding.difference)),
          inkProblems: ink
            .filter((finding) => finding.difference > MAX_INK_DIFFERENCE)
            .map(
              (finding) =>
                `${finding.elementId}: ${finding.canvas.toFixed(0)} on the canvas, ${finding.pdf.toFixed(0)} in the PDF`,
            ),
          pictures: drawn
            .filter((element) => element.emitter === "raster")
            .map((element) => `${element.type}: ${element.reason ?? ""}`),
        });
      }

      writeScene(
        {
          name: scene.name,
          covers: scene.covers,
          engine: pdf.engine,
          bytes: pdf.bytes.length,
          buildMs: pdf.buildMs,
          pages: results,
        },
        reportPictures,
        pdf.bytes,
      );

      for (const result of results) {
        expect
          .soft(result.differingShare, `page ${result.number}: share of differing pixels`)
          .toBeLessThanOrEqual(MAX_DIFFERING_SHARE);
        expect
          .soft(result.regionShare, `page ${result.number}: largest patch of differing pixels`)
          .toBeLessThanOrEqual(MAX_REGION_SHARE);
        expect
          .soft(result.inkProblems, `page ${result.number}: elements with more or less drawn`)
          .toEqual([]);
        expect
          .soft(
            result.textProblems,
            `page ${result.number}: lines of text not in the PDF as on the canvas`,
          )
          .toEqual([]);
      }
      // Nothing is a picture that the fidelity table does not send there (src/pdf/fidelity.ts).
      const allowed = PICTURES[scene.name] ?? [];
      for (const picture of results.flatMap((result) => result.pictures)) {
        expect
          .soft(
            allowed.some((reason) => reason.test(picture)),
            `drawn as a picture: ${picture}`,
          )
          .toBe(true);
      }
      for (const reason of allowed) {
        expect
          .soft(
            results.some((result) => result.pictures.some((picture) => reason.test(picture))),
            `the scene has a picture for the reason ${reason}`,
          )
          .toBe(true);
      }
    });
  }
});
