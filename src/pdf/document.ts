import { GState, jsPDF } from "jspdf";
import { documentName, pdfFileName } from "@/core/fileName";
import { DRAFT_MARK_OPACITY, DRAFT_MARK_SIZE_SHARE } from "@/core/limits";
import type { Rect, SceneElement, SheetInfo } from "@/core/sheets";
import { listSheets } from "@/core/sheets";
import type { JudgedElement } from "./fidelity";
import { elementRuns, emitterFor } from "./fidelity";
import { ImageEmitter } from "./imageEmitter";
import { PdfObjects } from "./pdfObjects";
import { RasterEmitter } from "./rasterEmitter";
import { TextEmitter } from "./text/textEmitter";
import type { BuiltPdf, DrawnElement, PdfPage, PdfRequest } from "./types";
import { NoSheetsError, PDF_ENGINE } from "./types";
import type { DrawSvg } from "./vectorEmitter";
import { VectorEmitter } from "./vectorEmitter";

/**
 * PDF document assembly (ARCHITECTURE §8.1, OUT-2, OUT-3, REV-9): one page per sheet, in sheet
 * order, each at its sheet's exact paper size, on white; the document's properties; and the
 * DRAFT mark. What is on a page is drawn by the emitters, each element by the one the fidelity
 * table (`fidelity.ts`) names for it, in drawing order.
 *
 * This module carries jsPDF, svg2pdf.js and fontkit and is only ever loaded on demand
 * (`loadPdfEngine()`).
 */

/** What every PDF from the app says made it. */
export const PDF_CREATOR = "Triya Board";
export const DRAFT_MARK = "DRAFT";

const orientationOf = (width: number, height: number) => (width > height ? "l" : "p");

/** Number, revision and title as the PDF's properties (OUT-3). */
export function pdfProperties(request: Pick<PdfRequest, "identity" | "draft">): {
  title: string;
  subject: string;
  keywords: string;
  creator: string;
} {
  const { identity, draft } = request;
  const number = identity.number?.trim() ?? "";
  const revision = identity.revision?.trim() ?? "";
  const subject = [
    number === "" ? "" : `Document ${number}`,
    revision === "" ? "" : `Revision ${revision}`,
    draft ? "DRAFT with unissued changes" : "",
  ].filter((part) => part !== "");
  const keywords = [number, revision === "" ? "" : `Rev ${revision}`, draft ? DRAFT_MARK : ""];
  return {
    title: documentName(identity),
    subject: subject.join(", "),
    keywords: keywords.filter((part) => part !== "").join(", "),
    creator: PDF_CREATOR,
  };
}

/** The word DRAFT across a page, corner to corner, with what is under it showing through. */
function markDraft(doc: jsPDF, width: number, height: number): void {
  const size = Math.min(width, height) * DRAFT_MARK_SIZE_SHARE;
  doc.saveGraphicsState();
  doc.setGState(new GState({ opacity: DRAFT_MARK_OPACITY }));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(size);
  doc.setTextColor(198, 40, 40);
  // The text runs up the page's diagonal with its middle in the middle of the page. jsPDF
  // turns text about the point it starts at, so that point is worked out here: half the
  // word's length back along the diagonal, and down by the height of the letters' middle.
  const angle = Math.atan2(height, width);
  const length = doc.getTextWidth(DRAFT_MARK);
  const middle = size * 0.36;
  const x = width / 2 - (length / 2) * Math.cos(angle) + middle * Math.sin(angle);
  const y = height / 2 + (length / 2) * Math.sin(angle) + middle * Math.cos(angle);
  doc.text(DRAFT_MARK, x, y, { angle: (angle * 180) / Math.PI });
  doc.restoreGraphicsState();
}

/** The label that prints with an arrow, if it has one. */
function labelOf(
  element: SceneElement,
  printing: ReadonlyMap<string, SceneElement>,
): SceneElement | undefined {
  if (element.type !== "arrow") return undefined;
  const bound = (element as { boundElements?: readonly { id: string; type: string }[] | null })
    .boundElements;
  for (const entry of bound ?? []) {
    if (entry.type !== "text") continue;
    const label = printing.get(entry.id);
    if (label) return label;
  }
  return undefined;
}

/**
 * The place an arrow is cut open for its label. Excalidraw clears exactly the label's box,
 * upright, whatever is there, so that is what is left out here.
 */
const labelHole = (label: SceneElement): Rect => ({
  x: label.x,
  y: label.y,
  width: label.width,
  height: label.height,
});

/** For tests: how the parts that need a browser are stood in for. */
export interface BuildOptions {
  readonly drawSvg?: DrawSvg;
  /** False leaves the PDF's streams unpacked, so a test can read them. */
  readonly compress?: boolean;
}

export async function buildPdf(request: PdfRequest, options: BuildOptions = {}): Promise<BuiltPdf> {
  const sheets = listSheets(request.elements);
  const first = sheets[0];
  if (!first) throw new NoSheetsError();
  const { tools } = request;
  const byId = new Map(request.elements.map((element) => [element.id, element]));

  const doc = new jsPDF({
    unit: "pt",
    format: [first.paper.width, first.paper.height],
    orientation: orientationOf(first.paper.width, first.paper.height),
    compress: options.compress ?? true,
    putOnlyUsedFonts: true,
  });
  doc.setProperties(pdfProperties(request));

  const objects = new PdfObjects(doc);
  const text = new TextEmitter(tools.text, objects);
  const images = new ImageEmitter(doc, objects, tools.image);
  const raster = new RasterEmitter(doc, tools.rasterise);
  const vector = new VectorEmitter(
    doc,
    objects,
    tools.vectorise,
    options.drawSvg ?? (await import("./svgDrawer")).drawSvgWithSvg2Pdf,
  );

  // Text is looked at once for the whole document: the fonts it needs are read once.
  const printsSomewhere = new Set(sheets.flatMap((sheet) => sheet.printingIds));
  await text.plan(request.elements.filter((element) => printsSomewhere.has(element.id)));

  const pages: PdfPage[] = [];
  for (const sheet of sheets) {
    const { width, height } = sheet.paper;
    if (sheet !== first) doc.addPage([width, height], orientationOf(width, height));
    // Always white paper, whatever the canvas's background or the screen's theme (OUT-2, CAN-3).
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, width, height, "F");

    const drawn = await drawSheet(sheet);
    if (request.draft) markDraft(doc, width, height);

    pages.push({
      sheetId: sheet.id,
      number: sheet.number,
      widthPt: width,
      heightPt: height,
      drawn,
    });
    request.onProgress?.(pages.length, sheets.length);
  }

  async function drawSheet(sheet: SheetInfo): Promise<DrawnElement[]> {
    const frame = byId.get(sheet.id);
    if (!frame) return [];
    const printing = new Map<string, SceneElement>();
    for (const id of sheet.printingIds) {
      const element = byId.get(id);
      if (element) printing.set(id, element);
    }
    // In the scene's order, which is the order things lie over each other in.
    const judged: JudgedElement[] = [];
    for (const element of request.elements) {
      if (!printing.has(element.id)) continue;
      const verdict = emitterFor(element, {
        textProblem: element.type === "text" ? text.problem(element) : undefined,
        imageProblem: element.type === "image" ? images.problem(element) : undefined,
        hasLabel: labelOf(element, printing) !== undefined,
      });
      judged.push({ element, verdict });
    }

    const drawn: DrawnElement[] = [];
    const note = (element: SceneElement, emitter: DrawnElement["emitter"], reason?: string) => {
      drawn.push({
        elementId: element.id,
        type: element.type,
        emitter,
        ...(reason === undefined ? {} : { reason }),
      });
    };
    const reasons = new Map(judged.map(({ element, verdict }) => [element.id, verdict.reason]));

    for (const run of elementRuns(judged, sheet, frame)) {
      if (run.kind === "vector") {
        const only = run.elements.length === 1 ? run.elements[0] : undefined;
        const label = only ? labelOf(only, printing) : undefined;
        await vector.draw(run.elements, sheet, frame, label ? labelHole(label) : undefined);
        for (const element of run.elements) note(element, "vector");
      } else if (run.kind === "text") {
        text.draw(run.elements, sheet);
        for (const element of run.elements) note(element, "text");
      } else {
        for (const element of run.elements) {
          if (run.kind === "image" && images.draw(element, sheet)) {
            note(element, "image");
            continue;
          }
          const label = labelOf(element, printing);
          await raster.draw(element, sheet, frame, label ? [label] : []);
          // Text stays text: under its picture, unseen, in the same place.
          if (element.type === "text") text.drawHidden(element, sheet);
          note(
            element,
            "raster",
            reasons.get(element.id) ?? "the PDF writer could not read the picture's file",
          );
        }
      }
    }
    return drawn;
  }

  return {
    bytes: doc.output("arraybuffer"),
    fileName: pdfFileName(request.identity, { draft: request.draft }),
    engine: PDF_ENGINE,
    pages,
  };
}
