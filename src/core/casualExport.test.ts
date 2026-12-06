import { describe, expect, it } from "vitest";
import {
  CASUAL_SHEET_ID,
  casualContent,
  casualPage,
  casualScene,
  casualSuggestion,
} from "./casualExport";
import { SHEET_FIT_MARGIN_MM } from "./limits";
import type { SceneElement } from "./sheets";
import { listSheets, mmToUnits, paperSize } from "./sheets";

function shape(id: string, x: number, y: number, more: Record<string, unknown> = {}): SceneElement {
  return { id, type: "rectangle", x, y, width: 100, height: 60, ...more };
}

const ids = (elements: readonly SceneElement[]) => elements.map((element) => element.id);

describe("what a casual export prints (OUT-4)", () => {
  const frame: SceneElement = { id: "frame", type: "frame", x: 0, y: 0, width: 500, height: 400 };
  const scene: SceneElement[] = [
    shape("a", 0, 0),
    shape("box", 200, 0, { boundElements: [{ id: "box-label", type: "text" }] }),
    { ...shape("box-label", 210, 10, { containerId: "box" }), type: "text" },
    shape("in-frame", 20, 300, { frameId: "frame" }),
    shape("gone", 900, 900, { isDeleted: true }),
    frame,
  ];

  it("is everything that was drawn, in drawing order, without frames and deleted things", () => {
    expect(ids(casualContent(scene, "everything"))).toEqual(["a", "box", "box-label", "in-frame"]);
  });

  it("is the selection alone when that is asked for", () => {
    expect(ids(casualContent(scene, "selection", ["a"]))).toEqual(["a"]);
    expect(casualContent(scene, "selection", [])).toEqual([]);
    expect(casualContent(scene, "selection", ["gone", "nobody"])).toEqual([]);
  });

  it("takes a label with its shape, and a shape with its label", () => {
    expect(ids(casualContent(scene, "selection", ["box"]))).toEqual(["box", "box-label"]);
    expect(ids(casualContent(scene, "selection", ["box-label"]))).toEqual(["box", "box-label"]);
  });

  it("takes what is in a selected frame, and never the frame", () => {
    expect(ids(casualContent(scene, "selection", ["frame"]))).toEqual(["in-frame"]);
  });
});

describe("the page of a casual export (OUT-4)", () => {
  it("suggests the paper on which the content prints largest", () => {
    expect(casualSuggestion([shape("a", 0, 0)])).toEqual({ size: "A4", orientation: "landscape" });
    expect(casualSuggestion([shape("a", 0, 0, { width: 60, height: 100 })])).toEqual({
      size: "A4",
      orientation: "portrait",
    });
    expect(casualSuggestion([shape("a", 0, 0)], "us")).toEqual({
      size: "Letter",
      orientation: "landscape",
    });
    expect(casualSuggestion([])).toBeUndefined();
  });

  it("prints small content at its drawn size, in the middle of the paper", () => {
    const page = casualPage(
      { x: 100, y: 200, width: 100, height: 60 },
      { size: "A4", orientation: "landscape" },
    );
    const paper = paperSize("A4", "landscape");
    expect(page.scale).toBe(1);
    expect(page.rect.width).toBeCloseTo(paper.width);
    expect(page.rect.height).toBeCloseTo(paper.height);
    expect(page.rect.x + page.rect.width / 2).toBeCloseTo(150);
    expect(page.rect.y + page.rect.height / 2).toBeCloseTo(230);
  });

  it("reduces large content until it fits inside the margins", () => {
    const bounds = { x: 0, y: 0, width: 4000, height: 1000 };
    const page = casualPage(bounds, { size: "A4", orientation: "portrait" });
    const paper = paperSize("A4", "portrait");
    const margin = mmToUnits(SHEET_FIT_MARGIN_MM);
    expect(page.scale).toBeCloseTo(4000 / (paper.width - 2 * margin));
    // The content keeps the margin on the sides that decide the scale.
    expect(bounds.x - page.rect.x).toBeCloseTo(margin * page.scale);
    expect(page.rect.height / page.rect.width).toBeCloseTo(paper.height / paper.width);
  });

  it("builds a scene with one sheet that prints all of the content", () => {
    const content = [shape("a", 0, 0), shape("b", 3000, 2000, { angle: 0.6 })];
    const made = casualScene(content, { size: "A3", orientation: "landscape" });
    expect(made).toBeDefined();
    const sheets = listSheets(made?.elements ?? []);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]).toMatchObject({
      id: CASUAL_SHEET_ID,
      size: "A3",
      orientation: "landscape",
      printingIds: ["a", "b"],
      crossingIds: [],
      fromPdf: false,
    });
    expect(sheets[0]?.scale).toBeCloseTo(made?.page.scale ?? 0);
    // The content is given back untouched.
    expect(made?.elements.slice(0, 2)).toEqual(content);
  });

  it("has no scene for nothing", () => {
    expect(casualScene([], { size: "A4", orientation: "portrait" })).toBeUndefined();
  });
});
