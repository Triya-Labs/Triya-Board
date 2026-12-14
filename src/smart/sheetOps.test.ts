import { describe, expect, it } from "vitest";
import type { SceneElement } from "@/core/sheets";
import { listSheets, paperSize } from "@/core/sheets";
import { readSheetMeta } from "@/core/triyaMeta";
import { reconcile } from "./reconcile";
import { addSheet, changeSheetPaper, moveSheet, removeSheet, reorderSheets } from "./sheetOps";
import { shapeElement, sheetElement, sheetMeta } from "./testSupport";

const A3 = paperSize("A3", "landscape");
const A4P = paperSize("A4", "portrait");

const names = (elements: readonly SceneElement[]) =>
  listSheets(elements).map(
    (sheet) => `${sheet.id}: ${elements.find((e) => e.id === sheet.id)?.name}`,
  );

/** Three sheets side by side, named as the reconciler names them. */
function threeSheets(): readonly SceneElement[] {
  return reconcile([
    sheetElement("a", sheetMeta(1)),
    sheetElement("b", sheetMeta(2, "A4", "portrait"), { x: 2000 }),
    sheetElement("c", sheetMeta(3, "Letter", "landscape"), { x: 4000 }),
  ]).elements;
}

const isSettled = (elements: readonly SceneElement[]) => !reconcile(elements).changed;

describe("addSheet (SHT-1)", () => {
  const rect = { x: 100, y: 100, ...A3 };

  it("adds a named frame with sheet metadata on top of the drawing", () => {
    const shape = shapeElement("r", 5000, 5000);
    const next = addSheet([shape], { id: "s", size: "A3", orientation: "landscape", rect });
    expect(next[0]).toBe(shape);
    expect(next[1]).toMatchObject({
      id: "s",
      type: "frame",
      ...rect,
      name: "Sheet 1 — A3 landscape",
      customData: {
        triya: { v: 1, kind: "sheet", size: "A3", orientation: "landscape", order: 1 },
      },
    });
    expect(isSettled(next)).toBe(true);
  });

  it("puts the new sheet at the end of the list, also after a gap", () => {
    const scene = reconcile([
      sheetElement("a", sheetMeta(1)),
      sheetElement("c", sheetMeta(5), { x: 4000 }),
    ]).elements;
    const next = addSheet(scene, {
      id: "new",
      size: "A4",
      orientation: "portrait",
      rect: { x: 8000, y: 0, ...A4P },
    });
    expect(listSheets(next).map((sheet) => [sheet.id, sheet.order, sheet.name])).toEqual([
      ["a", 1, "Sheet 1 — A3 landscape"],
      ["c", 5, "Sheet 2 — A3 landscape"],
      ["new", 6, "Sheet 3 — A4 portrait"],
    ]);
  });

  it("takes shapes that lie wholly inside in as the frame's children", () => {
    const inside = shapeElement("inside", 300, 300);
    const straddling = shapeElement("straddling", 80, 300);
    const outside = shapeElement("outside", 5000, 300);
    const taken = shapeElement("taken", 500, 500, 100, 60, { frameId: "other" });
    const next = addSheet([inside, straddling, outside, taken], {
      id: "s",
      size: "A3",
      orientation: "landscape",
      rect,
    });
    expect(next.map((element) => [element.id, element.frameId ?? null])).toEqual([
      ["inside", "s"],
      ["straddling", null],
      ["outside", null],
      ["taken", "other"],
      ["s", null],
    ]);
    // The ones that were not taken in are the very same objects.
    expect(next[1]).toBe(straddling);
    expect(next[2]).toBe(outside);
  });
});

describe("reorderSheets and moveSheet (SHT-4)", () => {
  it("moves a sheet down the list and renames every sheet that changed place", () => {
    const next = moveSheet(threeSheets(), "a", 1);
    expect(names(next)).toEqual([
      "b: Sheet 1 — A4 portrait",
      "a: Sheet 2 — A3 landscape",
      "c: Sheet 3 — Letter landscape",
    ]);
    expect(isSettled(next)).toBe(true);
  });

  it("moves a sheet up the list", () => {
    expect(listSheets(moveSheet(threeSheets(), "c", -1)).map((sheet) => sheet.id)).toEqual([
      "a",
      "c",
      "b",
    ]);
  });

  it("moves a sheet several places in one step, as the list's drag handle does", () => {
    expect(listSheets(moveSheet(threeSheets(), "a", 2)).map((sheet) => sheet.id)).toEqual([
      "b",
      "c",
      "a",
    ]);
    expect(listSheets(moveSheet(threeSheets(), "c", -2)).map((sheet) => sheet.id)).toEqual([
      "c",
      "a",
      "b",
    ]);
  });

  it("does nothing at the ends of the list, by no places, or for an id that is not a sheet", () => {
    const scene = threeSheets();
    expect(moveSheet(scene, "a", 0)).toBe(scene);
    expect(moveSheet(scene, "b", 2)).toBe(scene);
    expect(moveSheet(scene, "a", -1)).toBe(scene);
    expect(moveSheet(scene, "c", 1)).toBe(scene);
    expect(moveSheet(scene, "nobody", 1)).toBe(scene);
  });

  it("writes the order to each sheet's metadata, starting at 1", () => {
    const next = reorderSheets(threeSheets(), ["c", "a", "b"]);
    const orders = Object.fromEntries(
      next.map((element) => [element.id, readSheetMeta(element)?.order]),
    );
    expect(orders).toEqual({ c: 1, a: 2, b: 3 });
  });

  it("leaves the sheets that keep their place untouched", () => {
    const scene = threeSheets();
    const next = moveSheet(scene, "b", 1);
    expect(next[0]).toBe(scene[0]);
  });

  it("puts sheets it was not told about after the others, in their old order", () => {
    const next = reorderSheets(threeSheets(), ["c", "nobody"]);
    expect(listSheets(next).map((sheet) => sheet.id)).toEqual(["c", "a", "b"]);
  });
});

describe("changeSheetPaper (SHT-1)", () => {
  it("gives the sheet the new paper's shape and name, keeping its corner", () => {
    const next = changeSheetPaper(threeSheets(), "b", "A3", "landscape");
    const sheet = next.find((element) => element.id === "b");
    expect(sheet).toMatchObject({ x: 2000, y: 0, name: "Sheet 2 — A3 landscape" });
    expect(sheet?.width).toBeCloseTo(A3.width, 6);
    expect(sheet?.height).toBeCloseTo(A3.height, 6);
    expect(readSheetMeta(sheet as SceneElement)).toMatchObject({
      size: "A3",
      orientation: "landscape",
      order: 2,
    });
    expect(isSettled(next)).toBe(true);
  });

  it("keeps the sheet scale", () => {
    const scene = reconcile([sheetElement("a", sheetMeta(1), { scale: 2.5 })]).elements;
    const next = changeSheetPaper(scene, "a", "A4", "portrait");
    expect(listSheets(next)[0]?.scale).toBeCloseTo(2.5, 6);
    expect(next[0]?.width).toBeCloseTo(A4P.width * 2.5, 6);
  });

  it("drops a custom paper when a named size is chosen", () => {
    const meta = { ...sheetMeta(1), paper: { widthPt: 720, heightPt: 360 } };
    const scene = reconcile([sheetElement("a", meta)]).elements;
    const next = changeSheetPaper(scene, "a", "A4", "portrait");
    expect(readSheetMeta(next[0] as SceneElement)).toEqual(sheetMeta(1, "A4", "portrait"));
  });

  it("leaves a sheet made from a PDF page at the page's size (IN-3)", () => {
    const meta = {
      ...sheetMeta(1),
      paper: { widthPt: 720, heightPt: 360 },
      source: "pdf" as const,
    };
    const scene = reconcile([sheetElement("a", meta)]).elements;
    expect(changeSheetPaper(scene, "a", "A4", "portrait")).toBe(scene);
  });

  it("does nothing when the paper is the same, or the id is not a sheet", () => {
    const scene = threeSheets();
    expect(changeSheetPaper(scene, "a", "A3", "landscape")).toBe(scene);
    expect(changeSheetPaper(scene, "nobody", "A4", "portrait")).toBe(scene);
  });
});

describe("removeSheet", () => {
  it("removes the frame, keeps its content as scratch and renames the sheets after it", () => {
    const child = shapeElement("child", 2100, 100, 100, 60, { frameId: "b" });
    const other = shapeElement("other", 100, 100, 100, 60, { frameId: "a" });
    const next = removeSheet([child, other, ...threeSheets()], "b");
    expect(next.map((element) => element.id)).toEqual(["child", "other", "a", "c"]);
    expect(next[0]?.frameId).toBeNull();
    expect(next[1]).toBe(other);
    expect(names(next)).toEqual(["a: Sheet 1 — A3 landscape", "c: Sheet 2 — Letter landscape"]);
  });

  it("does nothing for an id that is not a sheet", () => {
    const scene = [shapeElement("r", 0, 0), ...threeSheets()];
    expect(removeSheet(scene, "r")).toBe(scene);
  });
});
