import type { jsPDF } from "jspdf";
import { PDF_RASTER_ELEMENT_MARGIN } from "@/core/limits";
import type { Rect, SceneElement, SheetInfo } from "@/core/sheets";
import { elementQuad } from "@/core/sheets";
import { rasterPixelSize } from "./geometry";
import type { RasteriseSheet } from "./types";

/**
 * The raster emitter (ARCHITECTURE §8.1): draws one element as a picture, the way the canvas
 * draws it, and lays the picture where the element is. Only what the fidelity table could not
 * give to another emitter comes here, and only that element is in the picture: it is
 * see-through around the element, so what was drawn before still shows.
 */

/** The part of a sheet a picture of an element covers: the element's box and a margin, inside the sheet. */
export function elementRegion(
  element: SceneElement,
  sheet: Rect,
  margin: number,
): Rect | undefined {
  const strokeWidth = (element as { strokeWidth?: number }).strokeWidth ?? 0;
  const quad = elementQuad(element, margin + strokeWidth * 2);
  const xs = quad.map((point) => point[0]);
  const ys = quad.map((point) => point[1]);
  const left = Math.max(sheet.x, Math.min(...xs));
  const top = Math.max(sheet.y, Math.min(...ys));
  const right = Math.min(sheet.x + sheet.width, Math.max(...xs));
  const bottom = Math.min(sheet.y + sheet.height, Math.max(...ys));
  if (!(right > left) || !(bottom > top)) return undefined;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export class RasterEmitter {
  private readonly doc: jsPDF;
  private readonly rasterise: RasteriseSheet;
  private count = 0;

  constructor(doc: jsPDF, rasterise: RasteriseSheet) {
    this.doc = doc;
    this.rasterise = rasterise;
  }

  /**
   * Draws one element as a picture. `unseen` are elements the canvas needs to see to draw it
   * right but that must not show themselves (the label an arrow is cut open behind).
   */
  async draw(
    element: SceneElement,
    sheet: SheetInfo,
    frame: SceneElement,
    unseen: readonly SceneElement[] = [],
  ): Promise<void> {
    const region = elementRegion(element, sheet.rect, PDF_RASTER_ELEMENT_MARGIN * sheet.scale);
    if (!region) return;
    const scale = sheet.paper.width / sheet.rect.width;
    const widthPt = region.width * scale;
    const heightPt = region.height * scale;
    const pixels = rasterPixelSize({ width: widthPt, height: heightPt });
    this.count += 1;
    const picture = await this.rasterise({
      elements: [element, ...unseen.map((other) => ({ ...other, opacity: 0 }))],
      // A frame of the sheet's kind laid over the region: the picture shows exactly that.
      frame: {
        ...frame,
        id: `${frame.id}:part-${this.count}`,
        x: region.x,
        y: region.y,
        width: region.width,
        height: region.height,
        customData: undefined,
      },
      width: pixels.width,
      height: pixels.height,
      quality: 1,
      format: "png",
      background: false,
    });
    this.doc.addImage(
      picture.bytes,
      "PNG",
      (region.x - sheet.rect.x) * scale,
      (region.y - sheet.rect.y) * scale,
      widthPt,
      heightPt,
      undefined,
      "FAST",
    );
  }
}
