import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { PIXEL_THRESHOLD } from "./thresholds.ts";

/** How two pictures of one page differ. */
export interface PageDifference {
  readonly width: number;
  readonly height: number;
  /** How many pixels differ, pixels that only differ by anti-aliasing left out. */
  readonly differing: number;
  /** `differing` as a share of the page. */
  readonly share: number;
  /** The size in pixels of the largest patch of differing pixels that touch. */
  readonly largestRegion: number;
  /** `largestRegion` as a share of the page. */
  readonly regionShare: number;
  /** Where that patch is: its bounding box. */
  readonly regionBox: { x: number; y: number; width: number; height: number } | null;
  /** The difference as a picture: the page in grey, differing pixels red. */
  readonly picture: Buffer;
}

export function decodePng(bytes: Buffer): PNG {
  return PNG.sync.read(bytes);
}

/**
 * The largest patch of marked pixels in which every pixel touches another, corners included.
 * `marked` holds one byte per pixel.
 */
export function largestRegion(
  marked: Uint8Array,
  width: number,
  height: number,
): { size: number; box: PageDifference["regionBox"] } {
  const seen = new Uint8Array(marked.length);
  const stack: number[] = [];
  let best = 0;
  let bestBox: PageDifference["regionBox"] = null;
  for (let start = 0; start < marked.length; start += 1) {
    if (marked[start] === 0 || seen[start] === 1) continue;
    let size = 0;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length > 0) {
      const at = stack.pop() as number;
      size += 1;
      const x = at % width;
      const y = (at - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const next = ny * width + nx;
          if (marked[next] === 0 || seen[next] === 1) continue;
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
    if (size > best) {
      best = size;
      bestBox = { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
    }
  }
  return { size: best, box: bestBox };
}

/** Compares two pictures of the same size, as the suite's limits read them. */
export function comparePages(canvas: PNG, pdf: PNG): PageDifference {
  if (canvas.width !== pdf.width || canvas.height !== pdf.height) {
    throw new Error(
      `The pictures differ in size: canvas ${canvas.width} × ${canvas.height}, PDF ${pdf.width} × ${pdf.height}`,
    );
  }
  const { width, height } = canvas;
  const output = new PNG({ width, height });
  const differing = pixelmatch(canvas.data, pdf.data, output.data, width, height, {
    threshold: PIXEL_THRESHOLD,
    includeAA: false,
    diffColor: [255, 0, 0],
    aaColor: [255, 200, 0],
  });
  const marked = new Uint8Array(width * height);
  for (let pixel = 0; pixel < marked.length; pixel += 1) {
    const at = pixel * 4;
    if (output.data[at] === 255 && output.data[at + 1] === 0 && output.data[at + 2] === 0) {
      marked[pixel] = 1;
    }
  }
  const region = largestRegion(marked, width, height);
  return {
    width,
    height,
    differing,
    share: differing / (width * height),
    largestRegion: region.size,
    regionShare: region.size / (width * height),
    regionBox: region.box,
    picture: PNG.sync.write(output),
  };
}

/** A rectangle of a picture, in pixels. */
export interface PixelBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * How much is drawn in a part of a picture: the sum over its pixels of how far each is from
 * white paper, 0 for white and 1 for a pixel with no light in one of its colours. Soft edges
 * and sharp edges of the same stroke come to the same amount, which is what makes this a
 * measure of what is there and not of how its edges fall on the pixels.
 */
export function inkIn(picture: PNG, box: PixelBox): number {
  const left = Math.max(0, Math.floor(box.x));
  const top = Math.max(0, Math.floor(box.y));
  const right = Math.min(picture.width, Math.ceil(box.x + box.width));
  const bottom = Math.min(picture.height, Math.ceil(box.y + box.height));
  let ink = 0;
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const at = (y * picture.width + x) * 4;
      const least = Math.min(
        picture.data[at] ?? 255,
        picture.data[at + 1] ?? 255,
        picture.data[at + 2] ?? 255,
      );
      ink += 1 - least / 255;
    }
  }
  return ink;
}

/** What is drawn where one element is, on the canvas and in the PDF. */
export interface InkFinding {
  readonly elementId: string;
  readonly canvas: number;
  readonly pdf: number;
  /** The difference as a share of the larger of the two amounts. */
  readonly difference: number;
}

/**
 * Compares the amount drawn inside each box. A box with next to nothing in it on both sides
 * (`floor` or less) counts as equal: a share of nothing says nothing.
 */
export function compareInk(
  canvas: PNG,
  pdf: PNG,
  boxes: readonly (PixelBox & { readonly elementId: string })[],
  floor: number,
): InkFinding[] {
  return boxes.map((box) => {
    const onCanvas = inkIn(canvas, box);
    const inPdf = inkIn(pdf, box);
    const larger = Math.max(onCanvas, inPdf);
    return {
      elementId: box.elementId,
      canvas: onCanvas,
      pdf: inPdf,
      difference: larger <= floor ? 0 : Math.abs(onCanvas - inPdf) / larger,
    };
  });
}
