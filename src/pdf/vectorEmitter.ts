import type { jsPDF } from "jspdf";
import type { Rect, SceneElement, SheetInfo } from "@/core/sheets";
import type { PdfObjects } from "./pdfObjects";
import { num } from "./pdfObjects";
import type { VectoriseSheet } from "./types";

/**
 * The vector emitter (ARCHITECTURE §8.1): shapes go into the PDF as the paths Excalidraw itself
 * writes for them. Its SVG export holds the same geometry the canvas draws, the wobble of the
 * hand-drawn style included (every element carries the seed its strokes are made from), and
 * svg2pdf.js (`svgDrawer.ts`) turns those paths into PDF paths. Nothing is drawn again here.
 */

/** Draws an SVG onto the current page of a document, filling the page. Replaceable for tests. */
export type DrawSvg = (
  doc: jsPDF,
  svg: SVGSVGElement,
  page: { width: number; height: number },
) => Promise<void>;

export class VectorEmitter {
  private readonly doc: jsPDF;
  private readonly objects: PdfObjects;
  private readonly vectorise: VectoriseSheet;
  private readonly drawSvg: DrawSvg;

  constructor(doc: jsPDF, objects: PdfObjects, vectorise: VectoriseSheet, drawSvg: DrawSvg) {
    this.doc = doc;
    this.objects = objects;
    this.vectorise = vectorise;
    this.drawSvg = drawSvg;
  }

  /**
   * Draws shapes onto the current page. `hole` is a rectangle on the canvas that is left out:
   * Excalidraw cuts an arrow open behind its label, and shows there whatever was drawn before.
   */
  async draw(
    elements: readonly SceneElement[],
    sheet: SheetInfo,
    frame: SceneElement,
    hole?: Rect,
  ): Promise<void> {
    const svg = await this.vectorise({ elements, frame });
    const { width, height } = sheet.paper;
    const { doc } = this;
    doc.saveGraphicsState();
    if (hole) {
      const scale = width / sheet.rect.width;
      const x = (hole.x - sheet.rect.x) * scale;
      const y = height - (hole.y + hole.height - sheet.rect.y) * scale;
      // The page with the hole taken out of it, by the even-odd rule.
      this.objects.content(
        `0 0 ${num(width)} ${num(height)} re`,
        `${num(x)} ${num(y)} ${num(hole.width * scale)} ${num(hole.height * scale)} re`,
        "W* n",
      );
    }
    try {
      await this.drawSvg(doc, svg, { width, height });
    } finally {
      doc.restoreGraphicsState();
    }
  }
}
