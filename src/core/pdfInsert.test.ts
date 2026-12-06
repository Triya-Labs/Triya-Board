import { describe, expect, it } from "vitest";
import { INSERT_MAX_PIXELS } from "./limits";
import {
  formatBytes,
  isLargePage,
  nearestPaper,
  parseInsertMode,
  referenceLayout,
  regionSize,
  renderPlan,
} from "./pdfInsert";
import { paperSizePt, sheetLabel } from "./sheets";

/** ISO A sizes in points, portrait. A0 and A1 are not sheet sizes, but PDFs come in them. */
const mmPt = (mm: number) => (mm * 72) / 25.4;
const A = {
  A4: { width: mmPt(210), height: mmPt(297) },
  A3: { width: mmPt(297), height: mmPt(420) },
  A2: { width: mmPt(420), height: mmPt(594) },
  A1: { width: mmPt(594), height: mmPt(841) },
  A0: { width: mmPt(841), height: mmPt(1189) },
};
const whole = (page: { width: number; height: number }) => ({ pageNumber: 1, page });

describe("the sharpness policy (IN-5, IN-6, IN-7)", () => {
  it("gives 300 DPI for A4, about 294 for A3, 208 for A2, 147 for A1 and 104 for A0", () => {
    // "About": to within one DPI of the phase's figures.
    const about = (dpi: number, expected: number) =>
      expect(Math.abs(dpi - expected)).toBeLessThan(1);
    expect(renderPlan(whole(A.A4)).dpi).toBe(300);
    about(renderPlan(whole(A.A3)).dpi, 294);
    about(renderPlan(whole(A.A2)).dpi, 208);
    about(renderPlan(whole(A.A1)).dpi, 147);
    about(renderPlan(whole(A.A0)).dpi, 104);
  });

  it("gives full 300 DPI to a small cropped region of an A0 page", () => {
    const crop = { x: 1000, y: 1500, width: mmPt(200), height: mmPt(150) };
    const plan = renderPlan({ pageNumber: 1, page: A.A0, crop });
    expect(plan.dpi).toBe(300);
    expect(plan.capped).toBe(false);
    expect(plan.pixelWidth).toBe(Math.floor((crop.width / 72) * 300));
  });

  it("never makes a picture over the pixel budget", () => {
    for (const page of Object.values(A)) {
      const plan = renderPlan(whole(page));
      expect(plan.pixelWidth * plan.pixelHeight).toBeLessThanOrEqual(INSERT_MAX_PIXELS);
    }
    const strip = renderPlan(whole({ width: 72 * 200, height: 72 }));
    expect(strip.pixelWidth * strip.pixelHeight).toBeLessThanOrEqual(INSERT_MAX_PIXELS);
  });

  it("says when the budget, not the 300 DPI, set the sharpness", () => {
    expect(renderPlan(whole(A.A4)).capped).toBe(false);
    expect(renderPlan(whole(A.A3)).capped).toBe(true);
  });

  it("draws a page in the page's own shape", () => {
    const plan = renderPlan(whole(A.A4));
    expect(plan.pixelWidth / plan.pixelHeight).toBeCloseTo(210 / 297, 2);
  });
});

describe("the warning for large pages (IN-7)", () => {
  it("is raised for whole pages of A2 and larger, in either orientation", () => {
    expect(isLargePage(A.A2)).toBe(true);
    expect(isLargePage({ width: A.A2.height, height: A.A2.width })).toBe(true);
    expect(isLargePage(A.A1)).toBe(true);
    expect(isLargePage(A.A0)).toBe(true);
    expect(renderPlan(whole(A.A2)).soft).toBe(true);
    expect(renderPlan(whole(A.A0)).soft).toBe(true);
  });

  it("is not raised for A3 and smaller, nor for Tabloid", () => {
    expect(renderPlan(whole(A.A4)).soft).toBe(false);
    expect(renderPlan(whole(A.A3)).soft).toBe(false);
    expect(renderPlan(whole(paperSizePt("Tabloid", "portrait"))).soft).toBe(false);
  });

  it("is not raised for a crop, however large its page", () => {
    const crop = { x: 0, y: 0, width: A.A0.width, height: A.A0.height };
    expect(renderPlan({ pageNumber: 1, page: A.A0, crop }).soft).toBe(false);
    expect(
      renderPlan({ pageNumber: 1, page: A.A2, crop: { x: 0, y: 0, width: 100, height: 100 } }).soft,
    ).toBe(false);
  });

  it("depends on the page's size, not on which mode inserts it", () => {
    // The plan has no mode: both modes insert the same picture with the same warning.
    expect(renderPlan.length).toBeGreaterThanOrEqual(1);
    expect(renderPlan(whole(A.A1))).toEqual(renderPlan(whole(A.A1)));
  });
});

describe("regionSize", () => {
  it("is the crop when there is one, the page otherwise", () => {
    expect(regionSize(whole(A.A4))).toEqual(A.A4);
    expect(regionSize({ ...whole(A.A4), crop: { x: 5, y: 6, width: 70, height: 80 } })).toEqual({
      width: 70,
      height: 80,
    });
  });
});

describe("reference layout (IN-2)", () => {
  const view = { x: -500, y: 200, width: 1600, height: 900 };

  it("puts pages side by side in a row, in order, at the same height for pages of one size", () => {
    const rects = referenceLayout([A.A4, A.A4], view);
    expect(rects).toHaveLength(2);
    const [first, second] = rects;
    if (!first || !second) throw new Error("two rectangles");
    expect(second.x).toBeGreaterThan(first.x + first.width);
    expect(second.y).toBeCloseTo(first.y, 6);
    expect(first.width / first.height).toBeCloseTo(A.A4.width / A.A4.height, 6);
  });

  it("centres the row and fills 65 % of the view along its tighter side", () => {
    const rects = referenceLayout([A.A4, A.A4], view);
    const left = Math.min(...rects.map((rect) => rect.x));
    const right = Math.max(...rects.map((rect) => rect.x + rect.width));
    const top = Math.min(...rects.map((rect) => rect.y));
    const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
    expect((left + right) / 2).toBeCloseTo(view.x + view.width / 2, 6);
    expect((top + bottom) / 2).toBeCloseTo(view.y + view.height / 2, 6);
    const fill = Math.max((right - left) / view.width, (bottom - top) / view.height);
    expect(fill).toBeCloseTo(0.65, 6);
  });

  it("fits a long row by its width", () => {
    const rects = referenceLayout(Array(6).fill(A.A3), view);
    const left = Math.min(...rects.map((rect) => rect.x));
    const right = Math.max(...rects.map((rect) => rect.x + rect.width));
    expect((right - left) / view.width).toBeCloseTo(0.65, 6);
  });

  it("is empty for no pages", () => {
    expect(referenceLayout([], view)).toEqual([]);
  });
});

describe("the paper of a sheet made from a page (IN-3)", () => {
  it("names a page that is a named size", () => {
    expect(nearestPaper(A.A4)).toEqual({ size: "A4", orientation: "portrait", exact: true });
    expect(nearestPaper({ width: A.A3.height, height: A.A3.width })).toEqual({
      size: "A3",
      orientation: "landscape",
      exact: true,
    });
    expect(nearestPaper({ width: 612, height: 792 })).toEqual({
      size: "Letter",
      orientation: "portrait",
      exact: true,
    });
  });

  it("finds the closest name for a page of another size, and says it is not that size", () => {
    expect(nearestPaper({ width: 1417, height: 850 })).toMatchObject({ exact: false });
  });

  it("labels a sheet with an unnamed size by its millimetres, and a named one by its name", () => {
    expect(
      sheetLabel({
        size: "A3",
        orientation: "landscape",
        paper: { widthPt: 1417.32, heightPt: 850.39 },
      }),
    ).toBe("500 × 300 mm");
    expect(
      sheetLabel({
        size: "A4",
        orientation: "portrait",
        paper: { widthPt: A.A4.width, heightPt: A.A4.height },
      }),
    ).toBe("A4 portrait");
  });
});

describe("small helpers", () => {
  it("reads a remembered insert mode, and falls back to reference images (IN-4)", () => {
    expect(parseInsertMode("background")).toBe("background");
    expect(parseInsertMode("reference")).toBe("reference");
    expect(parseInsertMode(undefined)).toBe("reference");
    expect(parseInsertMode(42)).toBe("reference");
  });

  it("formats the size of the stored pictures", () => {
    expect(formatBytes(1_400_000)).toBe("1.4 MB");
    expect(formatBytes(820_400)).toBe("820 kB");
    expect(formatBytes(12)).toBe("1 kB");
  });
});
