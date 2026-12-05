import { describe, expect, it } from "vitest";
import { MIN_PRINTED_TEXT_PT, SHEET_FIT_MARGIN_MM, SHEET_PLACEMENT_GAP } from "./limits";
import type { Rect, SceneElement } from "./sheets";
import {
  boundsOfElements,
  DEFAULT_SHEET_CHOICE,
  elementQuad,
  elementsToAdopt,
  elementsToFit,
  findSheets,
  fitSheet,
  isTextTooSmall,
  listSheets,
  mmToUnits,
  paperDimensions,
  paperSize,
  paperSizePt,
  parseSheetChoice,
  placeSheetRect,
  printedPointSize,
  relationToSheet,
  sheetName,
  sheetPaper,
  sheetScale,
  smallestPrintedTextPt,
} from "./sheets";
import type { SheetMeta, SheetOrientation, SheetSize } from "./triyaMeta";

const shape = (id: string, x: number, y: number, width: number, height: number, more = {}) =>
  ({ id, type: "rectangle", x, y, width, height, ...more }) satisfies SceneElement;

const sheetMeta = (
  order: number,
  size: SheetSize = "A3",
  orientation: SheetOrientation = "landscape",
): SheetMeta => ({ v: 1, kind: "sheet", size, orientation, order });

function sheet(id: string, x: number, y: number, meta: SheetMeta, scale = 1): SceneElement {
  const paper = paperSize(meta.size, meta.orientation);
  return {
    id,
    type: "frame",
    x,
    y,
    width: paper.width * scale,
    height: paper.height * scale,
    customData: { triya: meta },
  };
}

const SHEET: Rect = { x: 0, y: 0, width: 1000, height: 700 };

describe("paper sizes (SHT-1)", () => {
  // Millimetres from ISO 216 and inches from ANSI, converted here by hand: 96 units per inch.
  it.each([
    ["A4", "portrait", 793.7, 1122.52],
    ["A4", "landscape", 1122.52, 793.7],
    ["A3", "portrait", 1122.52, 1587.4],
    ["A3", "landscape", 1587.4, 1122.52],
    ["A2", "portrait", 1587.4, 2245.04],
    ["A2", "landscape", 2245.04, 1587.4],
    ["Letter", "portrait", 816, 1056],
    ["Letter", "landscape", 1056, 816],
    ["Tabloid", "portrait", 1056, 1632],
    ["Tabloid", "landscape", 1632, 1056],
  ] as const)("%s %s is %d × %d scene units", (size, orientation, width, height) => {
    const paper = paperSize(size, orientation);
    expect(paper.width).toBeCloseTo(width, 1);
    expect(paper.height).toBeCloseTo(height, 1);
  });

  it("gives the same paper in PDF points, at 72 to the inch", () => {
    expect(paperSizePt("Letter", "portrait").width).toBeCloseTo(612, 9);
    expect(paperSizePt("Letter", "portrait").height).toBeCloseTo(792, 9);
    expect(paperSizePt("A4", "portrait").width).toBeCloseTo(595.28, 2);
    expect(paperSizePt("A4", "portrait").height).toBeCloseTo(841.89, 2);
    expect(paperSizePt("A3", "landscape").width).toBeCloseTo(1190.55, 2);
  });

  it("uses a sheet's own paper when it carries one", () => {
    const meta: SheetMeta = { ...sheetMeta(1), paper: { widthPt: 720, heightPt: 360 } };
    expect(sheetPaper(meta)).toEqual({ width: 960, height: 480 });
  });
});

describe("a remembered paper choice (SHT-2)", () => {
  it("starts at A3 landscape", () => {
    expect(DEFAULT_SHEET_CHOICE).toEqual({ size: "A3", orientation: "landscape" });
  });

  it("is read back when it is a known size and orientation", () => {
    expect(parseSheetChoice({ size: "Letter", orientation: "portrait", extra: 1 })).toEqual({
      size: "Letter",
      orientation: "portrait",
    });
  });

  it.each([
    undefined,
    null,
    "A3",
    {},
    { size: "B5", orientation: "portrait" },
    { size: "A4", orientation: "sideways" },
  ])("is not read back from %j", (value) => {
    expect(parseSheetChoice(value)).toBeUndefined();
  });

  it("is described in the units the paper is known by", () => {
    expect(paperDimensions("A3", "landscape")).toBe("420 × 297 mm");
    expect(paperDimensions("A4", "portrait")).toBe("210 × 297 mm");
    expect(paperDimensions("Letter", "portrait")).toBe("8.5 × 11 in");
    expect(paperDimensions("Tabloid", "landscape")).toBe("17 × 11 in");
  });
});

describe("sheet scale", () => {
  it("is 1 for a frame the size of its paper, and never less", () => {
    const meta = sheetMeta(1);
    const paper = paperSize("A3", "landscape");
    expect(sheetScale(paper.width, meta)).toBe(1);
    expect(sheetScale(paper.width / 2, meta)).toBe(1);
  });

  it("is how many times wider than its paper the frame is", () => {
    const meta = sheetMeta(1);
    expect(sheetScale(paperSize("A3", "landscape").width * 2.5, meta)).toBeCloseTo(2.5, 10);
  });

  it("prints default 20-unit text at 15 pt on a sheet of scale 1", () => {
    expect(printedPointSize(20, 1)).toBe(15);
    expect(printedPointSize(20, 2)).toBe(7.5);
  });
});

describe("element bounds", () => {
  it("measures a line over its points, wherever it starts", () => {
    // Drawn from right to left and upwards: x and y are the start, at the bottom right.
    const line: SceneElement = {
      id: "l",
      type: "arrow",
      x: 300,
      y: 200,
      width: 100,
      height: 50,
      points: [
        [0, 0],
        [-100, -50],
      ],
    };
    expect(boundsOfElements([line])).toEqual({ x: 200, y: 150, width: 100, height: 50 });
  });

  it("turns the corners of a rotated shape about its centre", () => {
    const quad = elementQuad(shape("r", 0, 0, 100, 20, { angle: Math.PI / 2 }));
    const xs = quad.map(([px]) => Math.round(px));
    const ys = quad.map(([, py]) => Math.round(py));
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([40, 60]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([-40, 60]);
  });

  it("can widen the box before turning it, to take in a stroke", () => {
    const quad = elementQuad(shape("r", 10, 10, 100, 20), 5);
    expect(quad).toEqual([
      [5, 5],
      [115, 5],
      [115, 35],
      [5, 35],
    ]);
  });

  it("has no bounds for nothing", () => {
    expect(boundsOfElements([])).toBeUndefined();
  });
});

describe("what prints and what crosses (SHT-3, SHT-6)", () => {
  it("is inside when the whole shape lies on the sheet", () => {
    expect(relationToSheet(shape("a", 100, 100, 200, 100), SHEET)).toBe("inside");
  });

  it("is inside when the shape is drawn flush with the edge", () => {
    expect(relationToSheet(shape("a", 0, 0, 1000, 700), SHEET)).toBe("inside");
    expect(relationToSheet(shape("a", -0.4, 100, 200, 100), SHEET)).toBe("inside");
  });

  it("is outside when the shape lies off the sheet", () => {
    expect(relationToSheet(shape("a", 1200, 100, 200, 100), SHEET)).toBe("outside");
    expect(relationToSheet(shape("a", 100, -500, 200, 100), SHEET)).toBe("outside");
  });

  it("is outside when the shape only touches the edge from outside", () => {
    expect(relationToSheet(shape("a", 1000, 100, 200, 100), SHEET)).toBe("outside");
    expect(relationToSheet(shape("a", 999.8, 100, 200, 100), SHEET)).toBe("outside");
  });

  it("is crossing when the shape straddles an edge", () => {
    expect(relationToSheet(shape("a", 900, 100, 200, 100), SHEET)).toBe("crossing");
    expect(relationToSheet(shape("a", 100, 650, 200, 100), SHEET)).toBe("crossing");
    expect(relationToSheet(shape("a", -50, -50, 100, 100), SHEET)).toBe("crossing");
  });

  it("is crossing when the shape is larger than the sheet", () => {
    expect(relationToSheet(shape("a", -100, -100, 1200, 900), SHEET)).toBe("crossing");
  });

  it("is crossing when a rotation swings a corner over the edge", () => {
    // Upright, this bar lies inside. Turned a quarter, it reaches over the top edge.
    const bar = shape("a", 400, 10, 300, 20);
    expect(relationToSheet(bar, SHEET)).toBe("inside");
    expect(relationToSheet({ ...bar, angle: Math.PI / 2 }, SHEET)).toBe("crossing");
  });

  it("is outside when only the upright box of a rotated shape reaches the sheet", () => {
    // A long bar at 45°, just beyond the sheet's top-right corner. Its upright bounding box
    // overlaps the sheet; the bar itself does not.
    const bar = shape("a", 930, -85, 300, 10, { angle: Math.PI / 4 });
    const box = boundsOfElements([bar]);
    expect(box && box.x < 1000 && box.y + box.height > 0).toBe(true);
    expect(relationToSheet(bar, SHEET)).toBe("outside");
  });

  it("is inside when a rotated shape stays on the sheet", () => {
    expect(relationToSheet(shape("a", 400, 300, 200, 100, { angle: 1 }), SHEET)).toBe("inside");
  });

  it("classifies a straight line, which has no area", () => {
    const line = (x: number, toX: number): SceneElement => ({
      id: "l",
      type: "line",
      x,
      y: 300,
      width: toX - x,
      height: 0,
      points: [
        [0, 0],
        [toX - x, 0],
      ],
    });
    expect(relationToSheet(line(100, 400), SHEET)).toBe("inside");
    expect(relationToSheet(line(900, 1100), SHEET)).toBe("crossing");
    expect(relationToSheet(line(1100, 1300), SHEET)).toBe("outside");
  });
});

describe("listSheets", () => {
  const a3 = sheet("s1", 0, 0, sheetMeta(1));
  const a4 = sheet("s2", 2000, 0, sheetMeta(2, "A4", "portrait"), 2);

  it("lists sheets in order, with paper, scale and rectangle", () => {
    const [first, second] = listSheets([a4, a3]);
    expect(first).toMatchObject({
      id: "s1",
      number: 1,
      order: 1,
      size: "A3",
      orientation: "landscape",
      label: "A3 landscape",
      name: "Sheet 1 — A3 landscape",
      scale: 1,
      rect: { x: 0, y: 0 },
    });
    expect(first?.paper.width).toBeCloseTo(1190.55, 2);
    expect(second).toMatchObject({ id: "s2", number: 2, label: "A4 portrait", scale: 2 });
    expect(second?.paper.width).toBeCloseTo(595.28, 2);
    expect(second?.rect.width).toBeCloseTo(1587.4, 1);
  });

  it("numbers sheets by their place, not by the raw order value", () => {
    const sheets = listSheets([sheet("x", 0, 0, sheetMeta(7)), sheet("y", 0, 2000, sheetMeta(3))]);
    expect(sheets.map((info) => [info.id, info.number, info.order])).toEqual([
      ["y", 1, 3],
      ["x", 2, 7],
    ]);
  });

  it("puts sheets that share an order in drawing order", () => {
    const sheets = findSheets([
      sheet("copy", 0, 0, sheetMeta(1)),
      sheet("later", 0, 0, sheetMeta(2)),
      sheet("original", 0, 0, sheetMeta(1)),
    ]);
    expect(sheets.map((found) => found.element.id)).toEqual(["copy", "original", "later"]);
  });

  it("reports what prints and what crosses, by geometry alone", () => {
    const inside = shape("inside", 100, 100, 50, 50);
    // On the sheet without being the frame's child, and a child that has been left outside.
    const visitor = shape("visitor", 300, 300, 50, 50, { frameId: null });
    const stray = shape("stray", 5000, 5000, 50, 50, { frameId: "s1" });
    const straddling = shape("straddling", 1500, 500, 200, 50);
    const scratch = shape("scratch", 1700, 1300, 50, 50);
    const [info] = listSheets([inside, visitor, stray, a3, straddling, scratch]);
    expect(info?.printingIds).toEqual(["inside", "visitor", "straddling"]);
    expect(info?.crossingIds).toEqual(["straddling"]);
  });

  it("reports an element between two sheets as crossing both", () => {
    const left = sheet("left", 0, 0, sheetMeta(1));
    const right = sheet("right", left.width + 10, 0, sheetMeta(2));
    const bridge = shape("bridge", left.width - 50, 100, 200, 50);
    const sheets = listSheets([left, right, bridge]);
    expect(sheets.map((info) => info.crossingIds)).toEqual([["bridge"], ["bridge"]]);
  });

  it("ignores deleted elements, deleted sheets and frames", () => {
    const sheets = listSheets([
      a3,
      { ...a4, isDeleted: true },
      shape("gone", 100, 100, 50, 50, { isDeleted: true }),
      { id: "plain-frame", type: "frame", x: 50, y: 50, width: 300, height: 300 },
    ]);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]?.printingIds).toEqual([]);
  });

  it("does not take a frame without sheet metadata, or with metadata it cannot read, for a sheet", () => {
    expect(
      listSheets([
        { id: "f", type: "frame", x: 0, y: 0, width: 100, height: 100 },
        { ...a3, id: "newer", customData: { triya: { ...sheetMeta(1), v: 2 } } },
      ]),
    ).toEqual([]);
  });

  it("names a sheet after its place and its paper", () => {
    expect(sheetName(3, { size: "Tabloid", orientation: "portrait" })).toBe(
      "Sheet 3 — Tabloid portrait",
    );
  });
});

describe("elementsToAdopt", () => {
  it("takes in free shapes that lie wholly inside", () => {
    const ids = elementsToAdopt(
      [
        shape("in", 100, 100, 50, 50),
        shape("edge", 950, 100, 100, 50),
        shape("out", 2000, 100, 50, 50),
        shape("taken", 200, 200, 50, 50, { frameId: "other" }),
        { id: "frame", type: "frame", x: 300, y: 300, width: 100, height: 100 },
        shape("deleted", 400, 400, 10, 10, { isDeleted: true }),
      ],
      SHEET,
    );
    expect(ids).toEqual(["in"]);
  });

  it("takes a group whole or not at all", () => {
    const ids = elementsToAdopt(
      [
        shape("a1", 100, 100, 50, 50, { groupIds: ["inner", "A"] }),
        shape("a2", 200, 100, 50, 50, { groupIds: ["A"] }),
        shape("b1", 100, 300, 50, 50, { groupIds: ["B"] }),
        shape("b2", 980, 300, 50, 50, { groupIds: ["B"] }),
      ],
      SHEET,
    );
    expect(ids).toEqual(["a1", "a2"]);
  });
});

describe("placeSheetRect (SHT-1)", () => {
  const size = { width: 400, height: 300 };

  it("centres the sheet on the point", () => {
    expect(placeSheetRect([1000, 500], size, [])).toEqual({ x: 800, y: 350, ...size });
  });

  it("moves right, clear of a sheet that is in the way", () => {
    const other = { x: 700, y: 300, width: 400, height: 300 };
    expect(placeSheetRect([1000, 500], size, [other])).toEqual({
      x: 1100 + SHEET_PLACEMENT_GAP,
      y: 350,
      ...size,
    });
  });

  it("moves past a row of sheets", () => {
    const row = [0, 1, 2].map((index) => ({
      x: 700 + index * (400 + SHEET_PLACEMENT_GAP),
      y: 350,
      width: 400,
      height: 300,
    }));
    const placed = placeSheetRect([1000, 500], size, row);
    expect(placed.x).toBe(700 + 3 * (400 + SHEET_PLACEMENT_GAP));
  });

  it("ignores sheets that are not in the way", () => {
    const below = { x: 800, y: 2000, width: 400, height: 300 };
    expect(placeSheetRect([1000, 500], size, [below]).x).toBe(800);
  });
});

describe("fitSheet (SHT-5)", () => {
  const box = (width: number, height: number): Rect => ({ x: 1000, y: 2000, width, height });

  it("picks A4 for small content", () => {
    expect(fitSheet(box(400, 200))).toMatchObject({
      size: "A4",
      orientation: "landscape",
      scale: 1,
    });
  });

  it("switches orientation for tall content", () => {
    expect(fitSheet(box(200, 400))).toMatchObject({
      size: "A4",
      orientation: "portrait",
      scale: 1,
    });
    // Too tall for A4 landscape at full size, but not for A4 portrait.
    expect(fitSheet(box(600, 1000))).toMatchObject({
      size: "A4",
      orientation: "portrait",
      scale: 1,
    });
  });

  it("moves up a paper size before it shrinks the content", () => {
    // Fits A4 landscape only if shrunk; fits A3 landscape at full size.
    expect(fitSheet(box(1400, 900))).toMatchObject({
      size: "A3",
      orientation: "landscape",
      scale: 1,
    });
  });

  describe("with room kept free at the bottom, for a title strip (TTL-1)", () => {
    const A4L = paperSize("A4", "landscape");
    const margin = mmToUnits(SHEET_FIT_MARGIN_MM);

    it("fits the content above that room, with the margin on the other three sides", () => {
      const bottom = mmToUnits(25);
      // As high as the paper allows above the strip, at full size.
      const content = box(900, A4L.height - margin - bottom);
      const plan = fitSheet(content, "iso", SHEET_FIT_MARGIN_MM, 25);
      expect(plan).toMatchObject({ size: "A4", orientation: "landscape", scale: 1 });
      expect(content.y - plan.rect.y).toBeCloseTo(margin, 6);
      expect(plan.rect.y + plan.rect.height - (content.y + content.height)).toBeCloseTo(bottom, 6);
      // Left and right it is centred as before.
      expect(plan.rect.x + plan.rect.width / 2).toBeCloseTo(content.x + content.width / 2, 6);
    });

    it("needs a larger scale, or more paper, for content that only fitted without it", () => {
      const content = box(900, A4L.height - 2 * margin);
      const plain = fitSheet(content);
      expect(plain).toMatchObject({ size: "A4", orientation: "landscape" });
      expect(plain.scale).toBeCloseTo(1, 9);
      const plan = fitSheet(content, "iso", SHEET_FIT_MARGIN_MM, 25);
      const under = plan.rect.y + plan.rect.height - (content.y + content.height);
      expect(under).toBeGreaterThanOrEqual(mmToUnits(25) * plan.scale - 1e-6);
      // A4 landscape at full size no longer does: the next paper up takes it at full size.
      expect(plan).toMatchObject({ size: "A3", scale: 1 });
    });

    it("centres smaller content in the room above the strip", () => {
      const content = box(200, 100);
      const plan = fitSheet(content, "iso", SHEET_FIT_MARGIN_MM, 25);
      expect(plan).toMatchObject({ size: "A4", orientation: "landscape", scale: 1 });
      // The middle of the content is the middle of the room, measured from the sheet's top.
      const contentMiddle = content.y + content.height / 2 - plan.rect.y;
      expect(contentMiddle).toBeCloseTo((margin + A4L.height - mmToUnits(25)) / 2, 6);
    });

    it("is the plain fit when the room is no more than the margin", () => {
      const content = box(900, 500);
      expect(fitSheet(content, "iso", SHEET_FIT_MARGIN_MM, 0)).toEqual(fitSheet(content));
      expect(fitSheet(content, "iso", SHEET_FIT_MARGIN_MM, SHEET_FIT_MARGIN_MM)).toEqual(
        fitSheet(content),
      );
    });
  });

  it("stays in the preferred family of paper sizes when the scale is the same", () => {
    // Letter is a little smaller than A4, and Tabloid than A3.
    expect(fitSheet(box(400, 200), "iso").size).toBe("A4");
    expect(fitSheet(box(400, 200), "us").size).toBe("Letter");
    expect(fitSheet(box(1400, 900), "us")).toMatchObject({ size: "Tabloid", scale: 1 });
    // Wider than A4 portrait can take at full size. A3 does it in the family; Letter would be
    // smaller, but is not what someone on A-sizes prints on.
    expect(fitSheet(box(730, 950), "iso")).toMatchObject({ size: "A3", orientation: "portrait" });
    expect(fitSheet(box(730, 950), "us")).toMatchObject({
      size: "Letter",
      orientation: "portrait",
    });
  });

  it("leaves the preferred family when another paper lets the content print larger", () => {
    // Larger than Tabloid can take at full size; A2 takes more of it.
    const plan = fitSheet(box(6000, 1000), "us");
    expect(plan).toMatchObject({ size: "A2", orientation: "landscape" });
  });

  it("picks the smallest scale for content larger than any paper", () => {
    const wide = fitSheet(box(6000, 1000));
    expect(wide).toMatchObject({ size: "A2", orientation: "landscape" });
    const usableWidth = paperSize("A2", "landscape").width - (2 * (10 * 96)) / 25.4;
    expect(wide.scale).toBeCloseTo(6000 / usableWidth, 6);

    const tall = fitSheet(box(1000, 9000));
    expect(tall).toMatchObject({ size: "A2", orientation: "portrait" });
    expect(tall.scale).toBeGreaterThan(1);
  });

  it("centres the sheet on the content and keeps the paper's shape", () => {
    const content = box(6000, 1000);
    const plan = fitSheet(content);
    const paper = paperSize(plan.size, plan.orientation);
    expect(plan.rect.width).toBeCloseTo(paper.width * plan.scale, 6);
    expect(plan.rect.height).toBeCloseTo(paper.height * plan.scale, 6);
    expect(plan.rect.x + plan.rect.width / 2).toBeCloseTo(content.x + 3000, 6);
    expect(plan.rect.y + plan.rect.height / 2).toBeCloseTo(content.y + 500, 6);
  });

  it("leaves the margin free on every side", () => {
    const content = box(6000, 1000);
    const plan = fitSheet(content);
    const margin = ((10 * 96) / 25.4) * plan.scale;
    expect(content.x - plan.rect.x).toBeGreaterThanOrEqual(margin - 1e-6);
    expect(content.y - plan.rect.y).toBeGreaterThanOrEqual(margin - 1e-6);
  });

  it("warns at the threshold for small text", () => {
    expect(MIN_PRINTED_TEXT_PT).toBe(7);
    const text = (fontSize: number): SceneElement => ({
      id: `t${fontSize}`,
      type: "text",
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      fontSize,
    });
    // 28 units is 21 pt on paper at scale 1, and exactly 7 pt at scale 3.
    expect(smallestPrintedTextPt([text(40), text(28)], 3)).toBeCloseTo(7, 10);
    expect(isTextTooSmall(7)).toBe(false);
    expect(isTextTooSmall(smallestPrintedTextPt([text(40), text(28)], 3.01))).toBe(true);
    expect(isTextTooSmall(smallestPrintedTextPt([text(40)], 3.01))).toBe(false);
  });

  it("has no small text to warn about on a drawing without text", () => {
    expect(smallestPrintedTextPt([shape("a", 0, 0, 10, 10)], 5)).toBeNull();
    expect(isTextTooSmall(null)).toBe(false);
  });
});

describe("elementsToFit (SHT-5)", () => {
  const a3 = sheet("s1", 0, 0, sheetMeta(1));
  const onSheet = shape("on", 100, 100, 50, 50);
  const crossing = shape("crossing", 1550, 100, 100, 50);
  const scratch = shape("scratch", 3000, 100, 50, 50);
  const scene = [onSheet, crossing, a3, scratch];

  it("fits around the selection when there is one", () => {
    const chosen = elementsToFit(scene, ["on", "scratch"]);
    expect(chosen.from).toBe("selection");
    expect(chosen.elements.map((element) => element.id)).toEqual(["on", "scratch"]);
  });

  it("otherwise fits around everything that is not on a sheet yet", () => {
    const chosen = elementsToFit(scene, []);
    expect(chosen.from).toBe("unsheeted");
    expect(chosen.elements.map((element) => element.id)).toEqual(["scratch"]);
  });

  it("does not count a selected sheet as content", () => {
    const chosen = elementsToFit(scene, ["s1"]);
    expect(chosen.from).toBe("unsheeted");
  });
});
