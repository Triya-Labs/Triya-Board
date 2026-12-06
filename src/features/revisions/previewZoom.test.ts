import { describe, expect, it } from "vitest";
import { PDF_PREVIEW_MAX_PIXELS, PDF_PREVIEW_ZOOMS } from "@/core/limits";
import { previewPixelWidth, zoomStep } from "./previewZoom";

describe("the zoom of the issue preview (REV-2)", () => {
  const A3 = { widthPt: 1190.55, heightPt: 841.89 };

  it("draws a page as wide as it is shown, times the screen's density and the zoom", () => {
    expect(previewPixelWidth(800, 1, 1, A3)).toBe(800);
    expect(previewPixelWidth(800, 2, 1, A3)).toBe(1600);
    expect(previewPixelWidth(800, 2, 1.5, A3)).toBe(2400);
  });

  it("counts a screen as no denser than two pixels a point", () => {
    expect(previewPixelWidth(800, 3, 1, A3)).toBe(1600);
  });

  it("never asks for a picture larger than a canvas can be", () => {
    const width = previewPixelWidth(1100, 2, 4, A3);
    const height = (width * A3.heightPt) / A3.widthPt;
    expect(width).toBeLessThan(1100 * 2 * 4);
    expect(width * height).toBeLessThanOrEqual(PDF_PREVIEW_MAX_PIXELS);
    // … and no smaller than it has to be.
    expect((width + 1) * (((width + 1) * A3.heightPt) / A3.widthPt)).toBeGreaterThan(
      PDF_PREVIEW_MAX_PIXELS,
    );
  });

  it("moves between the zoom steps and stops at either end", () => {
    const first = PDF_PREVIEW_ZOOMS[0] ?? 1;
    const last = PDF_PREVIEW_ZOOMS.at(-1) ?? 1;
    expect(first).toBe(1);
    expect(zoomStep(1, 1)).toBe(PDF_PREVIEW_ZOOMS[1]);
    expect(zoomStep(PDF_PREVIEW_ZOOMS[1] ?? 0, -1)).toBe(1);
    expect(zoomStep(first, -1)).toBe(first);
    expect(zoomStep(last, 1)).toBe(last);
  });
});
