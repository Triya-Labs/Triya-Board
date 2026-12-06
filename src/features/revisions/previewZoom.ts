import { PDF_PREVIEW_MAX_PIXELS, PDF_PREVIEW_ZOOMS } from "@/core/limits";

/** The sums behind the zoom of the issue preview (REV-2). */

/**
 * How many pixels wide a page is drawn: as wide as it is shown, times the screen's density and
 * the zoom, within what a canvas can be (`PDF_PREVIEW_MAX_PIXELS`).
 */
export function previewPixelWidth(
  shownWidth: number,
  density: number,
  zoom: number,
  page: { readonly widthPt: number; readonly heightPt: number } | undefined,
): number {
  const wanted = Math.round(shownWidth * Math.min(density, 2) * zoom);
  if (!page || !(page.widthPt > 0) || !(page.heightPt > 0)) return wanted;
  const largest = Math.floor(Math.sqrt((PDF_PREVIEW_MAX_PIXELS * page.widthPt) / page.heightPt));
  return Math.max(1, Math.min(wanted, largest));
}

/** The zoom one step further in (+1) or out (−1), or the same at either end. */
export function zoomStep(zoom: number, direction: 1 | -1): number {
  const at = PDF_PREVIEW_ZOOMS.indexOf(zoom);
  const next = PDF_PREVIEW_ZOOMS[Math.max(at, 0) + direction];
  return next ?? zoom;
}
