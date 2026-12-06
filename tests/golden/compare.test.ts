import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { comparePages, largestRegion } from "./compare.ts";

function page(width: number, height: number, paint?: (x: number, y: number) => boolean): PNG {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      const value = paint?.(x, y) ? 0 : 255;
      png.data[at] = value;
      png.data[at + 1] = value;
      png.data[at + 2] = value;
      png.data[at + 3] = 255;
    }
  }
  return png;
}

describe("largestRegion", () => {
  it("measures the largest patch of touching pixels, corners included", () => {
    const width = 6;
    const marked = Uint8Array.from(
      [
        [1, 1, 0, 0, 0, 0],
        [0, 0, 1, 0, 0, 1],
        [0, 0, 0, 0, 0, 1],
        [0, 0, 0, 0, 0, 0],
      ].flat(),
    );
    const region = largestRegion(marked, width, 4);
    expect(region.size).toBe(3);
    expect(region.box).toEqual({ x: 0, y: 0, width: 3, height: 2 });
  });

  it("finds nothing on a clean page", () => {
    expect(largestRegion(new Uint8Array(12), 4, 3)).toEqual({ size: 0, box: null });
  });
});

describe("comparePages", () => {
  it("finds no difference between a page and itself", () => {
    const one = page(40, 30, (x, y) => x > 10 && x < 20 && y > 5 && y < 25);
    const difference = comparePages(one, one);
    expect(difference.differing).toBe(0);
    expect(difference.largestRegion).toBe(0);
  });

  it("counts a missing block, and reports it as one region", () => {
    const withBlock = page(100, 100, (x, y) => x >= 20 && x < 40 && y >= 20 && y < 40);
    const difference = comparePages(withBlock, page(100, 100));
    expect(difference.differing).toBe(400);
    expect(difference.share).toBeCloseTo(0.04);
    expect(difference.largestRegion).toBe(400);
    expect(difference.regionBox).toEqual({ x: 20, y: 20, width: 20, height: 20 });
  });

  it("tells two separate blocks apart", () => {
    const two = page(
      100,
      100,
      (x, y) => (x < 10 && y < 10) || (x >= 50 && x < 55 && y >= 50 && y < 55),
    );
    const difference = comparePages(two, page(100, 100));
    expect(difference.differing).toBe(125);
    expect(difference.largestRegion).toBe(100);
  });

  it("refuses pictures of different sizes", () => {
    expect(() => comparePages(page(10, 10), page(10, 11))).toThrow("differ in size");
  });
});
