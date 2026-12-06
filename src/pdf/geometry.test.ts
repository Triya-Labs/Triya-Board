import { describe, expect, it } from "vitest";
import type { SceneElement } from "@/core/sheets";
import { listSheets, paperSize } from "@/core/sheets";
import { crossingOnPage, rasterPixelSize, toPagePoint } from "./geometry";

const sheetFrame = (scale = 1): SceneElement => {
  const paper = paperSize("A4", "landscape");
  return {
    id: "sheet",
    type: "frame",
    x: 100,
    y: 200,
    width: paper.width * scale,
    height: paper.height * scale,
    customData: { triya: { v: 1, kind: "sheet", size: "A4", orientation: "landscape", order: 1 } },
  };
};
const box = (id: string, x: number, y: number, width: number, height: number): SceneElement => ({
  id,
  type: "rectangle",
  x,
  y,
  width,
  height,
});

describe("where a place on a sheet lands on its page", () => {
  it("maps the frame's corners onto the paper's corners", () => {
    const [sheet] = listSheets([sheetFrame()]);
    if (!sheet) throw new Error("the sheet is listed");
    expect(toPagePoint(sheet, [100, 200])).toEqual([0, 0]);
    const far = toPagePoint(sheet, [100 + sheet.rect.width, 200 + sheet.rect.height]);
    expect(far[0]).toBeCloseTo(841.89, 2);
    expect(far[1]).toBeCloseTo(595.28, 2);
  });

  it("is in points: 96 units on the canvas are 72 points on paper at scale 1", () => {
    const [sheet] = listSheets([sheetFrame()]);
    if (!sheet) throw new Error("the sheet is listed");
    const [x, y] = toPagePoint(sheet, [196, 296]);
    expect(x).toBeCloseTo(72, 6);
    expect(y).toBeCloseTo(72, 6);
  });

  it("shrinks by the sheet scale", () => {
    const [sheet] = listSheets([sheetFrame(2)]);
    if (!sheet) throw new Error("the sheet is listed");
    const [x, y] = toPagePoint(sheet, [196, 296]);
    expect(x).toBeCloseTo(36, 6);
    expect(y).toBeCloseTo(36, 6);
  });
});

describe("crossing elements on the page (SHT-6)", () => {
  it("lists each crossing element with its box in points, part of it off the page", () => {
    const elements = [
      sheetFrame(),
      box("inside", 200, 300, 96, 96),
      box("crossing", 4, 248, 192, 96),
      box("outside", -500, -500, 10, 10),
    ];
    const [sheet] = listSheets(elements);
    if (!sheet) throw new Error("the sheet is listed");
    const crossing = crossingOnPage(sheet, elements);
    expect(crossing.map((entry) => [entry.elementId, entry.type])).toEqual([
      ["crossing", "rectangle"],
    ]);
    const xs = crossing[0]?.quad.map((point) => Math.round(point[0])) ?? [];
    const ys = crossing[0]?.quad.map((point) => Math.round(point[1])) ?? [];
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-72, 72]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([36, 108]);
  });
});

describe("the size of a sheet's picture", () => {
  it("is 300 dots per inch on paper", () => {
    // A4: 8.27 × 11.69 inches.
    expect(rasterPixelSize({ width: 595.28, height: 841.89 })).toEqual({
      width: 2480,
      height: 3507,
    });
  });

  it("is never more pixels than the largest canvas a tablet draws, in the paper's shape", () => {
    for (const paper of [
      { width: 1190.55, height: 841.89 }, // A3 landscape
      { width: 1190.55, height: 1683.78 }, // A2 portrait
      { width: 10_000, height: 100 },
    ]) {
      const size = rasterPixelSize(paper);
      expect(size.width * size.height).toBeLessThanOrEqual(4096 * 4096);
      const shape = size.width / size.height / (paper.width / paper.height);
      expect(Math.abs(shape - 1)).toBeLessThan(0.01);
    }
    // A3 lands just under 300 DPI.
    const a3 = rasterPixelSize({ width: 1190.55, height: 841.89 });
    expect(a3.width / (1190.55 / 72)).toBeGreaterThan(290);
  });
});
