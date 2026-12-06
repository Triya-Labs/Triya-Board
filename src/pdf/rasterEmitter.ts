import { PDF_RASTER_JPEG_QUALITY } from "@/core/limits";
import { rasterPixelSize } from "./geometry";
import type { Emitter, RasteriseSheet } from "./types";

/**
 * The raster emitter (ARCHITECTURE §8.1): draws a run of elements as a picture, the way the
 * canvas draws them, and lays it over the whole page. The picture is of the sheet's rectangle
 * exactly, so whatever crosses the sheet's edge is cut off there (SHT-6).
 *
 * In Phase 5 it draws everything, so each page is one picture on white. Phase 6 leaves it only
 * what cannot be matched as vector; a picture that then lies over earlier output must be
 * see-through, which a JPEG cannot be.
 */
export function createRasterEmitter(rasterise: RasteriseSheet): Emitter {
  return {
    kind: "raster",
    async emit(page, run) {
      const pixels = rasterPixelSize(run.sheet.paper);
      const image = await rasterise({
        elements: run.elements,
        frame: run.frame,
        width: pixels.width,
        height: pixels.height,
        quality: PDF_RASTER_JPEG_QUALITY,
      });
      page.addImage(image, 0, 0, page.widthPt, page.heightPt);
    },
  };
}
