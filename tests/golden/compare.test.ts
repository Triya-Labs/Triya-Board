import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { compareInk, comparePages, inkIn, largestRegion } from "./compare.ts";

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

describe("how much is drawn in a part of a picture", () => {
  /** A white picture with black pixels at the given places. */
  function picture(width: number, height: number, black: [x: number, y: number][]): PNG {
    const png = new PNG({ width, height });
    png.data.fill(255);
    for (const [x, y] of black) {
      const at = (y * width + x) * 4;
      png.data[at] = 0;
      png.data[at + 1] = 0;
      png.data[at + 2] = 0;
    }
    return png;
  }

  it("counts a black pixel as one, white as none, and a tint by its darkest colour", () => {
    const png = picture(10, 10, [
      [2, 2],
      [3, 2],
    ]);
    expect(inkIn(png, { x: 0, y: 0, width: 10, height: 10 })).toBe(2);
    expect(inkIn(png, { x: 3, y: 0, width: 7, height: 10 })).toBe(1);
    png.data[0] = 255;
    png.data[1] = 255;
    png.data[2] = 127.5;
    expect(inkIn(png, { x: 0, y: 0, width: 1, height: 1 })).toBeCloseTo(0.5, 2);
    // A box that reaches beyond the picture is cut off at its edge.
    expect(inkIn(png, { x: -5, y: -5, width: 100, height: 100 })).toBeCloseTo(2.5, 2);
  });

  it("is the same for a sharp stroke and for the same stroke with soft edges", () => {
    const sharp = picture(10, 3, [
      [4, 1],
      [5, 1],
    ]);
    const soft = picture(10, 3, []);
    for (const [x, share] of [
      [3, 0.5],
      [4, 1],
      [5, 0.5],
    ] as const) {
      const at = (1 * 10 + x) * 4;
      soft.data[at] = soft.data[at + 1] = soft.data[at + 2] = Math.round(255 * (1 - share));
    }
    const box = { x: 0, y: 0, width: 10, height: 3 };
    expect(inkIn(soft, box)).toBeCloseTo(inkIn(sharp, box), 1);
  });

  it("compares box by box, and takes next to nothing on both sides as equal", () => {
    const canvas = picture(20, 10, [
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
      [12, 5],
    ]);
    const pdf = picture(20, 10, [
      [1, 1],
      [2, 1],
      [12, 5],
      [13, 5],
    ]);
    const findings = compareInk(
      canvas,
      pdf,
      [
        { elementId: "half", x: 0, y: 0, width: 10, height: 10 },
        { elementId: "faint", x: 10, y: 0, width: 10, height: 10 },
      ],
      3,
    );
    expect(findings).toEqual([
      { elementId: "half", canvas: 4, pdf: 2, difference: 0.5 },
      { elementId: "faint", canvas: 1, pdf: 2, difference: 0 },
    ]);
  });
});
