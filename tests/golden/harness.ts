import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { SceneElement, SheetInfo } from "../../src/core/sheets.ts";
import { elementQuad } from "../../src/core/sheets.ts";
import type { PdfTestHook } from "../../src/pdf/testHook.ts";
import type { BuiltPdf } from "../../src/pdf/types.ts";
import { dropFiles, waitForCanvas } from "../e2e/canvas.ts";
import { expect } from "../e2e/fixtures.ts";
import { startAtHome } from "../e2e/home.ts";
import { stampParts } from "../e2e/pdfInsert.ts";
import { chooseStripVariant, skipAuthorPrompt, stripParts } from "../e2e/strip.ts";
import type { PixelBox } from "./compare.ts";
import type { SceneDefinition } from "./scenes.ts";
import type { ExpectedLine } from "./text.ts";
import { PIXELS_PER_POINT } from "./thresholds.ts";

/**
 * What the fidelity suite does in the app (docs/TESTING.md): open a scene of the corpus as a
 * board, have the app's engine make its PDF, and get the two pictures and the text places that
 * are compared.
 */

declare global {
  interface Window {
    __triyaPdf?: PdfTestHook;
  }
}

const corpusFile = (scene: SceneDefinition) =>
  new URL(`corpus/${scene.name}.excalidraw`, import.meta.url);

const fromDataUrl = (url: string) => Buffer.from(url.slice(url.indexOf(",") + 1), "base64");

/** Opens a scene the way any drawing comes in: as a file dropped on the home screen. */
export async function openScene(page: Page, scene: SceneDefinition): Promise<void> {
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
  // The title strips are on their sheets, or gone, before anything is compared. A sheet made
  // from a PDF page has a stamp instead (TTL-4).
  const wantsStrip = scene.strip !== "none" && scene.sheets.some((sheet) => !sheet.fromPdf);
  await expect
    .poll(async () => (await stripParts(page)).length > 0, { message: "title strips" })
    .toBe(wantsStrip);
  const wantsStamp = scene.sheets.some((sheet) => sheet.fromPdf);
  await expect
    .poll(async () => (await stampParts(page)).length > 0, { message: "stamps" })
    .toBe(wantsStamp);
  // Every picture the scene uses has been decoded.
  const pictures = Object.keys(
    (JSON.parse(readFileSync(corpusFile(scene), "utf8")) as { files: object }).files,
  );
  await expect
    .poll(() =>
      page.evaluate((ids) => window.__triyaCanvas?.availableFileIds(ids).length, pictures),
    )
    .toBe(pictures.length);
}

export interface MadePdf {
  readonly bytes: Buffer;
  readonly base64: string;
  readonly engine: string;
  readonly pages: BuiltPdf["pages"];
  readonly buildMs: number;
  /** The board the PDF was made of. */
  readonly elements: readonly SceneElement[];
}

/** Has the app's engine make the PDF of the open board. */
export async function makePdf(page: Page, title: string): Promise<MadePdf> {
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
    { title },
  );
  return {
    ...built,
    bytes: Buffer.from(built.base64, "base64"),
    elements: built.elements as unknown as readonly SceneElement[],
  };
}

/** A change made to the board before the canvas draws it: for showing that the suite sees it. */
export interface SceneChange {
  /** Elements the canvas leaves out. */
  readonly omit?: readonly string[];
  /** Fields the canvas draws elements with instead of their own. */
  readonly patch?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

export interface SheetPictures {
  /** The PDF's page as pdf.js draws it. */
  readonly pdf: Buffer;
  /** The canvas's own picture of the sheet: the same elements, light on white. */
  readonly canvas: Buffer;
  /** Where the canvas starts each line of text. */
  readonly lines: ExpectedLine[];
}

/**
 * The two pictures of one sheet, at the same size, and the place of every line of text on it.
 * `change` alters what the canvas draws, and only that.
 */
export async function sheetPictures(
  page: Page,
  pdf: MadePdf,
  sheet: SheetInfo,
  pageNumber: number,
  change: SceneChange = {},
): Promise<SheetPictures> {
  const width = Math.round(sheet.paper.width * PIXELS_PER_POINT);
  const height = Math.round(sheet.paper.height * PIXELS_PER_POINT);
  const drawn = await page.evaluate(
    async ({ base64, pageNumber, sheetId, printingIds, width, height, change }) => {
      const hook = window.__triyaPdf;
      const canvas = window.__triyaCanvas;
      if (!hook || !canvas) throw new Error("The app is not open for tests");
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
      const pdf = await hook.drawPage(bytes.buffer, pageNumber, width);
      const omitted = new Set(change.omit ?? []);
      const printing = new Set(printingIds.filter((id) => !omitted.has(id)));
      const all = canvas
        .getElements()
        .map((element) => ({ ...element, ...change.patch?.[element.id] }) as typeof element);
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
        const svg = await tools.vectorise({ elements: [element] as never, frame: frame as never });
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
          // The line hangs on its anchor: its left end, middle or right end. How wide the
          // canvas makes the line says where it starts. (Text that runs right to left is
          // taken as the browser lays this drawing out.)
          if (!/[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text)) {
            const font = `${node.getAttribute("font-size")} ${node.getAttribute("font-family")}`;
            const lineWidth = tools.text.measure(font, text);
            const anchor = node.getAttribute("text-anchor");
            const hangs = Number(node.getAttribute("x"));
            left =
              anchor === "middle"
                ? hangs - lineWidth / 2
                : anchor === "end"
                  ? hangs - lineWidth
                  : hangs;
            right = left + lineWidth;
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
      base64: pdf.base64,
      pageNumber,
      sheetId: sheet.id,
      printingIds: [...sheet.printingIds],
      width,
      height,
      change,
    },
  );

  // From the drawing's own measure to points from the page's bottom-left corner.
  const toPoints = sheet.paper.width / drawn.frameWidth;
  const onPage = (x: number, y: number) =>
    x >= 0 && y >= 0 && x <= drawn.frameWidth && y * toPoints <= sheet.paper.height;
  return {
    pdf: fromDataUrl(drawn.pdf),
    canvas: Buffer.from(drawn.canvas, "base64"),
    lines: drawn.lines.map((line) => ({
      elementId: line.elementId,
      text: line.text,
      x: line.x * toPoints,
      y: sheet.paper.height - line.y * toPoints,
      // A line that runs over the sheet's edge is cut off there, as on the canvas (SHT-6).
      cutAtEdge: !onPage(line.x, line.y) || !onPage(line.endX, line.endY),
    })),
  };
}

/**
 * Where each printing element of a sheet is in the two pictures: the upright box around it,
 * with room for its stroke, in pixels.
 */
export function elementBoxes(pdf: MadePdf, sheet: SheetInfo): (PixelBox & { elementId: string })[] {
  const printing = new Set(sheet.printingIds);
  const scale = (sheet.paper.width / sheet.rect.width) * PIXELS_PER_POINT;
  const boxes: (PixelBox & { elementId: string })[] = [];
  for (const element of pdf.elements) {
    if (!printing.has(element.id)) continue;
    const stroke = (element as { strokeWidth?: number }).strokeWidth ?? 1;
    const quad = elementQuad(element, stroke * 2 + 2);
    const xs = quad.map((point) => (point[0] - sheet.rect.x) * scale);
    const ys = quad.map((point) => (point[1] - sheet.rect.y) * scale);
    boxes.push({
      elementId: element.id,
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    });
  }
  return boxes;
}
