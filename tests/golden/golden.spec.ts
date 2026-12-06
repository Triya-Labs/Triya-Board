import { readFileSync } from "node:fs";
import type { SceneElement } from "../../src/core/sheets.ts";
import { listSheets } from "../../src/core/sheets.ts";
import type { PdfTestHook } from "../../src/pdf/testHook.ts";
import { dropFiles, waitForCanvas } from "../e2e/canvas.ts";
import { expect, test } from "../e2e/fixtures.ts";
import { startAtHome } from "../e2e/home.ts";
import { chooseStripVariant, skipAuthorPrompt, stripParts } from "../e2e/strip.ts";
import { comparePages, decodePng } from "./compare.ts";
import type { PageResult } from "./report.ts";
import { writeScene } from "./report.ts";
import type { SceneDefinition } from "./scenes.ts";
import { SCENES } from "./scenes.ts";
import type { ExpectedLine } from "./text.ts";
import { findLine, pdfTextItems } from "./text.ts";
import {
  MAX_DIFFERING_SHARE,
  MAX_REGION_SHARE,
  MAX_TEXT_OFFSET_PT,
  PIXELS_PER_POINT,
} from "./thresholds.ts";

declare global {
  interface Window {
    __triyaPdf?: PdfTestHook;
  }
}

const corpusFile = (scene: SceneDefinition) =>
  new URL(`corpus/${scene.name}.excalidraw`, import.meta.url);

const fromDataUrl = (url: string) => Buffer.from(url.slice(url.indexOf(",") + 1), "base64");

/**
 * The PDF fidelity suite (OUT-1, OUT-5; docs/TESTING.md): every scene of the corpus is opened
 * in the app as a board, its PDF is made by the app's engine, and each page of the PDF, as
 * pdf.js draws it, is compared with the canvas's own picture of the sheet.
 */
test.describe("PDF fidelity", () => {
  for (const scene of SCENES) {
    test(`${scene.name}: ${scene.covers}`, async ({ page }) => {
      // The scene comes in the way any drawing does: as a file dropped on the home screen.
      await startAtHome(page);
      await dropFiles(page, page.getByTestId("home"), [
        {
          name: `${scene.name}.excalidraw`,
          mimeType: "application/json",
          bytes: readFileSync(corpusFile(scene)),
        },
      ]);
      await waitForCanvas(page);
      await skipAuthorPrompt(page);
      if (scene.strip) await chooseStripVariant(page, scene.strip);
      // The title strips are on their sheets, or gone, before anything is compared.
      const wantsStrip = scene.strip !== "none";
      await expect
        .poll(async () => (await stripParts(page)).length > 0, { message: "title strips" })
        .toBe(wantsStrip);
      // Every picture the scene uses has been decoded.
      const pictures = Object.keys(
        (JSON.parse(readFileSync(corpusFile(scene), "utf8")) as { files: object }).files,
      );
      await expect
        .poll(() =>
          page.evaluate((ids) => window.__triyaCanvas?.availableFileIds(ids).length, pictures),
        )
        .toBe(pictures.length);

      const built = await page.evaluate(
        async ({ title }) => {
          const hook = window.__triyaPdf;
          const canvas = window.__triyaCanvas;
          if (!hook || !canvas) throw new Error("The app is not open for tests");
          const started = performance.now();
          const pdf = await hook.build({
            identity: { title, number: "GOLD-001", revision: "A" },
            draft: false,
          });
          const buildMs = Math.round(performance.now() - started);
          let binary = "";
          const bytes = new Uint8Array(pdf.bytes);
          for (let at = 0; at < bytes.length; at += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
          }
          return {
            base64: btoa(binary),
            engine: pdf.engine,
            pages: pdf.pages,
            buildMs,
            elements: canvas.getElements(),
          };
        },
        { title: scene.name },
      );
      const elements = built.elements as unknown as readonly SceneElement[];
      const sheets = listSheets(elements);
      expect(built.pages.map((made) => made.sheetId)).toEqual(sheets.map((sheet) => sheet.id));
      expect(sheets).toHaveLength(scene.sheets.length);

      const pdfText = await pdfTextItems(Buffer.from(built.base64, "base64"));

      const results: PageResult[] = [];
      const reportPictures: { page: number; canvas: Buffer; pdf: Buffer; difference: Buffer }[] =
        [];
      for (const [index, sheet] of sheets.entries()) {
        const width = Math.round(sheet.paper.width * PIXELS_PER_POINT);
        const height = Math.round(sheet.paper.height * PIXELS_PER_POINT);
        const drawn = await page.evaluate(
          async ({ base64, pageNumber, sheetId, printingIds, width, height }) => {
            const hook = window.__triyaPdf;
            const canvas = window.__triyaCanvas;
            if (!hook || !canvas) throw new Error("The app is not open for tests");
            const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
            const pdf = await hook.drawPage(bytes.buffer, pageNumber, width);
            // The canvas's own picture of the same sheet: the same elements, light on white.
            const all = canvas.getElements();
            const printing = new Set(printingIds);
            const frame = all.find((element) => element.id === sheetId);
            if (!frame) throw new Error("The sheet is gone");
            const picture = await canvas.renderSheetImage({
              elements: all.filter((element) => printing.has(element.id)) as never,
              frame: frame as never,
              width,
              height,
              quality: 1,
              format: "png",
            });
            let binary = "";
            for (let at = 0; at < picture.bytes.length; at += 0x8000) {
              binary += String.fromCharCode(...picture.bytes.subarray(at, at + 0x8000));
            }

            // Where the canvas starts each line of text: read from Excalidraw's own drawing of
            // each text element, laid out by the browser in the canvas's fonts.
            const lines: {
              elementId: string;
              text: string;
              x: number;
              y: number;
              endX: number;
              endY: number;
            }[] = [];
            const tools = canvas.printTools();
            for (const element of all) {
              if (element.type !== "text" || !printing.has(element.id)) continue;
              const svg = await tools.vectorise({
                elements: [element] as never,
                frame: frame as never,
              });
              svg.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none";
              document.body.append(svg);
              for (const node of svg.querySelectorAll("text")) {
                const text = node.textContent ?? "";
                if (text.trim() === "") continue;
                let left = Number.POSITIVE_INFINITY;
                let right = Number.NEGATIVE_INFINITY;
                let baseline = 0;
                for (let index = 0; index < node.getNumberOfChars(); index += 1) {
                  const start = node.getStartPositionOfChar(index);
                  const end = node.getEndPositionOfChar(index);
                  left = Math.min(left, start.x, end.x);
                  right = Math.max(right, start.x, end.x);
                  baseline = start.y;
                }
                // The line hangs on its anchor: its left end, middle or right end. How wide
                // the canvas makes the line says where it starts. (Text that runs right to
                // left is taken as the browser lays this drawing out.)
                if (!/[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text)) {
                  const font = `${node.getAttribute("font-size")} ${node.getAttribute("font-family")}`;
                  const width = tools.text.measure(font, text);
                  const anchor = node.getAttribute("text-anchor");
                  const hangs = Number(node.getAttribute("x"));
                  left =
                    anchor === "middle"
                      ? hangs - width / 2
                      : anchor === "end"
                        ? hangs - width
                        : hangs;
                  right = left + width;
                }
                const matrix = node.getCTM();
                if (!matrix) continue;
                const place = new DOMPoint(left, baseline).matrixTransform(matrix);
                const far = new DOMPoint(right, baseline).matrixTransform(matrix);
                lines.push({
                  elementId: element.id,
                  text,
                  x: place.x,
                  y: place.y,
                  endX: far.x,
                  endY: far.y,
                });
              }
              svg.remove();
            }
            return { pdf, canvas: btoa(binary), lines, frameWidth: frame.width };
          },
          {
            base64: built.base64,
            pageNumber: index + 1,
            sheetId: sheet.id,
            printingIds: [...sheet.printingIds],
            width,
            height,
          },
        );
        const canvasPicture = Buffer.from(drawn.canvas, "base64");
        const pdfPicture = fromDataUrl(drawn.pdf);
        const difference = comparePages(decodePng(canvasPicture), decodePng(pdfPicture));
        reportPictures.push({
          page: index + 1,
          canvas: canvasPicture,
          pdf: pdfPicture,
          difference: difference.picture,
        });
        // From the drawing's own measure to points from the page's bottom-left corner.
        const toPoints = sheet.paper.width / drawn.frameWidth;
        const onPage = (x: number, y: number) =>
          x >= 0 && y >= 0 && x <= drawn.frameWidth && y * toPoints <= sheet.paper.height;
        const expected: ExpectedLine[] = drawn.lines.map((line) => ({
          elementId: line.elementId,
          text: line.text,
          x: line.x * toPoints,
          y: sheet.paper.height - line.y * toPoints,
          // A line that runs over the sheet's edge is cut off there, as on the canvas (SHT-6).
          cutAtEdge: !onPage(line.x, line.y) || !onPage(line.endX, line.endY),
        }));
        const findings = expected.map((line) => findLine(line, pdfText[index] ?? []));
        const emitters: Record<string, number> = {};
        for (const element of built.pages[index]?.drawn ?? []) {
          emitters[element.emitter] = (emitters[element.emitter] ?? 0) + 1;
        }
        results.push({
          number: index + 1,
          paper: `${sheet.label}, sheet scale ${Number(sheet.scale.toFixed(2))}`,
          differingShare: difference.share,
          regionShare: difference.regionShare,
          regionBox: difference.regionBox,
          textLines: expected.length,
          textProblems: findings
            .filter((finding) => !finding.ok || (finding.offsetPt ?? 0) > MAX_TEXT_OFFSET_PT)
            .map(({ elementId, line, offsetPt, found }) => ({ elementId, line, offsetPt, found })),
          largestTextOffsetPt: Math.max(0, ...findings.map((finding) => finding.offsetPt ?? 0)),
          emitters,
          pictures: (built.pages[index]?.drawn ?? [])
            .filter((element) => element.emitter === "raster")
            .map((element) => `${element.type}: ${element.reason ?? ""}`),
        });
      }

      writeScene(
        {
          name: scene.name,
          covers: scene.covers,
          engine: built.engine,
          bytes: Buffer.from(built.base64, "base64").length,
          buildMs: built.buildMs,
          pages: results,
        },
        reportPictures,
        Buffer.from(built.base64, "base64"),
      );

      for (const result of results) {
        expect
          .soft(result.differingShare, `page ${result.number}: share of differing pixels`)
          .toBeLessThanOrEqual(MAX_DIFFERING_SHARE);
        expect
          .soft(result.regionShare, `page ${result.number}: largest patch of differing pixels`)
          .toBeLessThanOrEqual(MAX_REGION_SHARE);
        expect
          .soft(
            result.textProblems,
            `page ${result.number}: lines of text not in the PDF as on the canvas`,
          )
          .toEqual([]);
      }
    });
  }
});
