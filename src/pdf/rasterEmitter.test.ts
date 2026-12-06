import { describe, expect, it } from "vitest";
import { elementRegion } from "./rasterEmitter";
import { shape } from "./testSupport";

const SHEET = { x: 0, y: 0, width: 1000, height: 700 };

describe("the part of a sheet a picture of one element covers", () => {
  it("is the element's box with a margin", () => {
    expect(elementRegion(shape("a", 100, 200, 50, 30), SHEET, 24)).toEqual({
      x: 76,
      y: 176,
      width: 98,
      height: 78,
    });
  });

  it("grows with the element's stroke", () => {
    const thick = { ...shape("a", 100, 200, 50, 30), strokeWidth: 4 };
    expect(elementRegion(thick, SHEET, 24)).toEqual({ x: 68, y: 168, width: 114, height: 94 });
  });

  it("covers a turned element wherever it reaches", () => {
    const turned = { ...shape("a", 100, 200, 100, 20), angle: Math.PI / 2 };
    const region = elementRegion(turned, SHEET, 0);
    expect(region?.x).toBeCloseTo(140);
    expect(region?.y).toBeCloseTo(160);
    expect(region?.width).toBeCloseTo(20);
    expect(region?.height).toBeCloseTo(100);
  });

  it("stops at the sheet's edge, and is nothing for an element beside the sheet", () => {
    expect(elementRegion(shape("a", 980, 690, 50, 30), SHEET, 24)).toEqual({
      x: 956,
      y: 666,
      width: 44,
      height: 34,
    });
    expect(elementRegion(shape("a", 2000, 200, 50, 30), SHEET, 24)).toBeUndefined();
  });
});
