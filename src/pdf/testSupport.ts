import type { SceneElement } from "@/core/sheets";
import { paperSize } from "@/core/sheets";
import type { SheetOrientation, SheetSize } from "@/core/triyaMeta";
import type { RasteriseSheet, SheetImageRequest } from "./types";

/**
 * Helpers for the unit tests of the PDF engine. They run without a browser, so the picture of a
 * sheet is a stand-in: a tiny JPEG made for this repository (8 × 6 pixels, white with a black
 * mark, drawn on a canvas and saved at quality 80).
 */
const TINY_JPEG =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAGAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAhEAAABQQCAwAAAAAAAAAAAAAAAQIDBQQGERQSEyEiYf/EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCiaKLnWryr5KpuPYgHmSRTw+i2jXcwjK+8j5KzxX4Mse/wgAAH/9k=";

export function tinyJpeg(): Uint8Array {
  return Uint8Array.from(atob(TINY_JPEG), (character) => character.charCodeAt(0));
}

/** A rasteriser that records what it was asked for and answers with the tiny JPEG. */
export function recordingRasteriser(): {
  readonly rasterise: RasteriseSheet;
  readonly requests: SheetImageRequest[];
} {
  const requests: SheetImageRequest[] = [];
  return {
    requests,
    rasterise: async (request) => {
      requests.push(request);
      return { bytes: tinyJpeg(), width: 8, height: 6 };
    },
  };
}

/** A sheet's frame. `scale` is the sheet scale k: the frame is that many times its paper. */
export function sheet(
  id: string,
  size: SheetSize,
  orientation: SheetOrientation,
  order: number,
  options: { x?: number; y?: number; scale?: number } = {},
): SceneElement {
  const paper = paperSize(size, orientation);
  const scale = options.scale ?? 1;
  return {
    id,
    type: "frame",
    x: options.x ?? 0,
    y: options.y ?? 0,
    width: paper.width * scale,
    height: paper.height * scale,
    customData: { triya: { v: 1, kind: "sheet", size, orientation, order } },
  };
}

export function shape(
  id: string,
  x: number,
  y: number,
  width = 50,
  height = 50,
  type = "rectangle",
): SceneElement {
  return { id, type, x, y, width, height };
}
