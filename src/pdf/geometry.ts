import { PDF_RASTER_DPI, PDF_RASTER_MAX_PIXELS } from "@/core/limits";
import type { Point, Quad, SceneElement, SheetInfo, Size } from "@/core/sheets";
import { elementQuad, POINTS_PER_INCH } from "@/core/sheets";

/**
 * Where things on a sheet land on its page (ARCHITECTURE §8.1): the sheet's frame is mapped onto
 * the paper, so a sheet at scale k prints at 1/k of its size on the canvas.
 */

/** A place on the canvas as a place on the sheet's page, in points from the top-left corner. */
export function toPagePoint(sheet: Pick<SheetInfo, "rect" | "paper">, point: Point): Point {
  return [
    ((point[0] - sheet.rect.x) * sheet.paper.width) / sheet.rect.width,
    ((point[1] - sheet.rect.y) * sheet.paper.height) / sheet.rect.height,
  ];
}

/** An element that crosses its sheet's edge, as the issue preview flags it (SHT-6). */
export interface CrossingOnPage {
  readonly elementId: string;
  readonly type: string;
  /** The element's box on the page, in points. Part of it lies outside the page. */
  readonly quad: Quad;
}

/** The elements that cross a sheet's edge, each with its box on the page. */
export function crossingOnPage(
  sheet: SheetInfo,
  elements: readonly SceneElement[],
): CrossingOnPage[] {
  const crossing = new Set(sheet.crossingIds);
  return elements
    .filter((element) => crossing.has(element.id))
    .map((element) => {
      const quad = elementQuad(element);
      return {
        elementId: element.id,
        type: element.type,
        quad: [
          toPagePoint(sheet, quad[0]),
          toPagePoint(sheet, quad[1]),
          toPagePoint(sheet, quad[2]),
          toPagePoint(sheet, quad[3]),
        ],
      };
    });
}

/**
 * The size in pixels of a picture that is this large on paper, in points: 300 dots per inch,
 * and never more pixels than the largest canvas a tablet draws. The shape is kept.
 */
export function rasterPixelSize(
  paper: Size,
  dpi = PDF_RASTER_DPI,
  maxPixels = PDF_RASTER_MAX_PIXELS,
): Size {
  const width = (paper.width / POINTS_PER_INCH) * dpi;
  const height = (paper.height / POINTS_PER_INCH) * dpi;
  const shrink = Math.min(1, Math.sqrt(maxPixels / (width * height)));
  return {
    width: Math.max(1, Math.floor(width * shrink)),
    height: Math.max(1, Math.floor(height * shrink)),
  };
}
