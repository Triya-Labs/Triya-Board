import { GState, jsPDF } from "jspdf";
import { documentName, pdfFileName } from "@/core/fileName";
import { DRAFT_MARK_OPACITY, DRAFT_MARK_SIZE_SHARE } from "@/core/limits";
import { listSheets } from "@/core/sheets";
import { elementRuns } from "./fidelity";
import { createRasterEmitter } from "./rasterEmitter";
import type { BuiltPdf, Emitter, EmitterKind, PageSurface, PdfPage, PdfRequest } from "./types";
import { NoSheetsError, PDF_ENGINE } from "./types";

/**
 * PDF document assembly (ARCHITECTURE §8.1, OUT-2, OUT-3, REV-9): one page per sheet, in sheet
 * order, each at its sheet's exact paper size, on white; the document's properties; and the
 * DRAFT mark. What is on a page is drawn by the emitters.
 *
 * This module carries jsPDF and is only ever loaded on demand (`loadPdfEngine()`).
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

export async function buildPdf(request: PdfRequest): Promise<BuiltPdf> {
  const sheets = listSheets(request.elements);
  const first = sheets[0];
  if (!first) throw new NoSheetsError();

  const emitters: Readonly<Record<EmitterKind, Emitter>> = {
    raster: createRasterEmitter(request.rasterise),
  };

  const doc = new jsPDF({
    unit: "pt",
    format: [first.paper.width, first.paper.height],
    orientation: orientationOf(first.paper.width, first.paper.height),
    compress: true,
    putOnlyUsedFonts: true,
  });
  doc.setProperties(pdfProperties(request));

  const pages: PdfPage[] = [];
  for (const sheet of sheets) {
    const { width, height } = sheet.paper;
    if (sheet !== first) doc.addPage([width, height], orientationOf(width, height));
    // Always white paper, whatever the canvas's background or the screen's theme (OUT-2, CAN-3).
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, width, height, "F");

    const surface: PageSurface = {
      widthPt: width,
      heightPt: height,
      addImage: (image, x, y, w, h) => {
        // "NONE": the JPEG goes in as it is, without being taken apart and packed again.
        doc.addImage(image.bytes, "JPEG", x, y, w, h, undefined, "NONE");
      },
    };
    for (const run of elementRuns(request.elements, sheet)) {
      await emitters[run.kind].emit(surface, run);
    }
    if (request.draft) markDraft(doc, width, height);

    pages.push({ sheetId: sheet.id, number: sheet.number, widthPt: width, heightPt: height });
    request.onProgress?.(pages.length, sheets.length);
  }

  return {
    bytes: doc.output("arraybuffer"),
    fileName: pdfFileName(request.identity, { draft: request.draft }),
    engine: PDF_ENGINE,
    pages,
  };
}
