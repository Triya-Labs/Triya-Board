import { describe, expect, it } from "vitest";
import type { Rect, SceneElement } from "@/core/sheets";
import { findSheets, paperSize, rectOf, sheetPaper } from "@/core/sheets";
import { readSheetMeta, SHEET_ORIENTATIONS, SHEET_SIZES } from "@/core/triyaMeta";
import type { SmartRule } from "./reconcile";
import { reconcile } from "./reconcile";
import { randomSource, shapeElement, sheetElement, sheetMeta } from "./testSupport";

const A3 = paperSize("A3", "landscape");

describe("reconcile: sheets", () => {
  it("names each sheet after its place in the list and its paper", () => {
    const scene = [
      sheetElement("b", sheetMeta(2, "A4", "portrait"), { x: 3000 }),
      sheetElement("a", sheetMeta(1)),
    ];
    const result = reconcile(scene);
    expect(result.changed).toBe(true);
    expect(result.elements.map((element) => element.name)).toEqual([
      "Sheet 2 — A4 portrait",
      "Sheet 1 — A3 landscape",
    ]);
  });

  it("puts back a name the user typed over", () => {
    const scene = [sheetElement("a", sheetMeta(1), { name: "My drawing" })];
    expect(reconcile(scene).elements[0]?.name).toBe("Sheet 1 — A3 landscape");
  });

  it("changes nothing on a scene that is in order, and returns the very same array", () => {
    const scene = reconcile([sheetElement("a", sheetMeta(1)), shapeElement("r", 10, 10)]).elements;
    const again = reconcile(scene);
    expect(again.changed).toBe(false);
    expect(again.elements).toBe(scene);
  });

  it("keeps the objects of the elements it does not change", () => {
    const shape = shapeElement("r", 10, 10);
    const fine = reconcile([sheetElement("a", sheetMeta(1))]).elements[0] as SceneElement;
    const off = sheetElement("b", sheetMeta(2), { x: 3000, name: "off" });
    const result = reconcile([shape, fine, off]);
    expect(result.elements[0]).toBe(shape);
    expect(result.elements[1]).toBe(fine);
    expect(result.elements[2]).not.toBe(off);
  });

  it("forces a resized sheet back to its paper's shape, from its width", () => {
    const sheet = { ...sheetElement("a", sheetMeta(1)), width: A3.width * 2, height: 500 };
    const [fixed] = reconcile([sheet]).elements;
    expect(fixed?.width).toBeCloseTo(A3.width * 2, 6);
    expect(fixed?.height).toBeCloseTo(A3.height * 2, 6);
    expect([fixed?.x, fixed?.y]).toEqual([0, 0]);
  });

  it("never lets a sheet be smaller than its paper", () => {
    const sheet = { ...sheetElement("a", sheetMeta(1)), width: 300, height: 200 };
    const [fixed] = reconcile([sheet]).elements;
    expect(fixed?.width).toBeCloseTo(A3.width, 6);
    expect(fixed?.height).toBeCloseTo(A3.height, 6);
  });

  it("stands a rotated sheet upright", () => {
    const sheet = { ...sheetElement("a", sheetMeta(1)), angle: 0.3 };
    expect(reconcile([sheet]).elements[0]?.angle).toBe(0);
  });

  it("uses a sheet's own paper when it carries one", () => {
    const meta = { ...sheetMeta(1), paper: { widthPt: 720, heightPt: 360 } };
    const sheet = { ...sheetElement("a", meta), width: 1920, height: 100 };
    const [fixed] = reconcile([sheet]).elements;
    expect(sheetPaper(meta)).toEqual({ width: 960, height: 480 });
    expect([fixed?.width, fixed?.height]).toEqual([1920, 960]);
  });

  describe("after a resize, with the rectangle the sheet had before", () => {
    const before: Rect = { x: 100, y: 200, width: A3.width, height: A3.height };
    const settled = (now: Partial<Rect>) => {
      const sheet = { ...sheetElement("a", sheetMeta(1)), ...before, ...now };
      const result = reconcile([sheet], { settledSheets: new Map([["a", before]]) });
      return rectOf(result.elements[0] as SceneElement);
    };

    it("follows the height when only the bottom edge was dragged", () => {
      const rect = settled({ height: A3.height * 1.5 });
      expect(rect.width).toBeCloseTo(A3.width * 1.5, 6);
      expect(rect.height).toBeCloseTo(A3.height * 1.5, 6);
      expect([rect.x, rect.y]).toEqual([100, 200]);
    });

    it("follows the width when only the right edge was dragged", () => {
      const rect = settled({ width: A3.width * 2 });
      expect(rect.height).toBeCloseTo(A3.height * 2, 6);
      expect([rect.x, rect.y]).toEqual([100, 200]);
    });

    it("takes in the whole of what a corner was dragged out to", () => {
      const rect = settled({ width: A3.width * 1.2, height: A3.height * 1.8 });
      expect(rect.width).toBeCloseTo(A3.width * 1.8, 6);
      expect(rect.height).toBeCloseTo(A3.height * 1.8, 6);
    });

    it("keeps the bottom-right corner in place when the top-left one was dragged", () => {
      // Dragged up and left by different amounts: the frame now starts earlier and is larger.
      const rect = settled({
        x: 100 - A3.width,
        y: 200 - 100,
        width: A3.width * 2,
        height: A3.height + 100,
      });
      expect(rect.width).toBeCloseTo(A3.width * 2, 6);
      expect(rect.height).toBeCloseTo(A3.height * 2, 6);
      expect(rect.x + rect.width).toBeCloseTo(before.x + before.width, 6);
      expect(rect.y + rect.height).toBeCloseTo(before.y + before.height, 6);
    });

    it("leaves a sheet alone that was only moved", () => {
      const sheet = { ...sheetElement("a", sheetMeta(1), { name: "Sheet 1 — A3 landscape" }) };
      const moved = { ...sheet, x: 900, y: -50 };
      const result = reconcile([moved], { settledSheets: new Map([["a", rectOf(sheet)]]) });
      expect(result.changed).toBe(false);
    });
  });

  it("gives duplicated sheets orders of their own, the copy after its original", () => {
    const scene = [
      sheetElement("first", sheetMeta(1)),
      sheetElement("second", sheetMeta(2), { x: 2000 }),
      sheetElement("third", sheetMeta(3), { x: 4000 }),
      // A copy of the second sheet, as Excalidraw's duplicate makes it: same metadata, on top.
      sheetElement("copy", sheetMeta(2), { x: 2000, y: 1500 }),
    ];
    const result = reconcile(scene).elements;
    expect(result.map((element) => [element.id, readSheetMeta(element)?.order])).toEqual([
      ["first", 1],
      ["second", 2],
      ["third", 4],
      ["copy", 3],
    ]);
    expect(result.find((element) => element.id === "copy")?.name).toBe("Sheet 3 — A3 landscape");
    expect(result.find((element) => element.id === "third")?.name).toBe("Sheet 4 — A3 landscape");
  });

  it("leaves a gap in the orders alone, so that undoing a delete puts the sheet back in place", () => {
    const scene = reconcile([
      sheetElement("first", sheetMeta(1)),
      sheetElement("third", sheetMeta(3), { x: 4000 }),
    ]).elements;
    expect(scene.map((element) => readSheetMeta(element)?.order)).toEqual([1, 3]);
    expect(scene[1]?.name).toBe("Sheet 2 — A3 landscape");
  });
});

describe("reconcile: what it must never do", () => {
  it("never alters an element without Triya Board metadata", () => {
    const plainFrame: SceneElement = {
      id: "frame",
      type: "frame",
      x: 0,
      y: 0,
      width: 123,
      height: 45,
      angle: 0.4,
      name: "Mine",
    };
    const foreign = shapeElement("foreign", 5, 5, 10, 10, { customData: { other: { v: 1 } } });
    const scene = [plainFrame, foreign, shapeElement("r", 1, 2), sheetElement("s", sheetMeta(1))];
    const result = reconcile(scene);
    expect(result.elements[0]).toBe(plainFrame);
    expect(result.elements[1]).toBe(foreign);
    expect(result.elements[2]).toBe(scene[2]);
  });

  it("never alters an element whose metadata it does not understand", () => {
    const newer = {
      ...sheetElement("newer", sheetMeta(1)),
      width: 10,
      name: "From the future",
      customData: { triya: { ...sheetMeta(1), v: 2 } },
    };
    const unknownSize = {
      ...sheetElement("b0", sheetMeta(1)),
      width: 10,
      customData: { triya: { ...sheetMeta(1), size: "B0" } },
    };
    const result = reconcile([newer, unknownSize]);
    expect(result.changed).toBe(false);
  });

  it("runs every rule, each on the result of the one before", () => {
    const rename = (suffix: string): SmartRule => ({
      name: suffix,
      apply: (elements) =>
        elements.map((element) => ({ ...element, name: `${element.name}${suffix}` })),
    });
    const result = reconcile([{ ...shapeElement("r", 0, 0), name: "x" }], {}, [
      rename("a"),
      rename("b"),
    ]);
    expect(result.elements[0]?.name).toBe("xab");
    expect(result.changed).toBe(true);
  });
});

/**
 * The property test (ARCHITECTURE §6.4): on any scene, reconciling the result of a
 * reconciliation changes nothing, and elements without metadata come through untouched. The
 * corpus is 400 random scenes from a fixed seed; a failure names the scene's number.
 */
describe("reconcile: properties", () => {
  const TYPES = ["rectangle", "ellipse", "text", "arrow", "frame", "freedraw"] as const;

  function randomScene(seed: number): { scene: SceneElement[]; settled: Map<string, Rect> } {
    const random = randomSource(seed);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
    const between = (low: number, high: number) => low + random() * (high - low);
    const scene: SceneElement[] = [];
    const settled = new Map<string, Rect>();
    const count = Math.floor(between(0, 14));
    for (let index = 0; index < count; index += 1) {
      const id = `e${index}`;
      const roll = random();
      if (roll < 0.45) {
        // A sheet, in some state of disorder.
        const meta = sheetMeta(
          Math.floor(between(-2, 6)) + (random() < 0.2 ? 0.5 : 0),
          pick(SHEET_SIZES),
          pick(SHEET_ORIENTATIONS),
        );
        const sheet = sheetElement(id, meta, {
          x: between(-5000, 5000),
          y: between(-5000, 5000),
          scale: random() < 0.5 ? 1 : between(0.2, 4),
          name: random() < 0.5 ? null : `Sheet ${Math.floor(between(1, 5))} — whatever`,
        });
        const distorted: SceneElement = {
          ...sheet,
          width: random() < 0.5 ? sheet.width : between(1, 6000),
          height: random() < 0.5 ? sheet.height : between(1, 6000),
          angle: random() < 0.2 ? between(-3, 3) : 0,
          isDeleted: random() < 0.1,
        };
        scene.push(distorted);
        if (random() < 0.6) {
          settled.set(id, {
            x: random() < 0.5 ? distorted.x : between(-5000, 5000),
            y: random() < 0.5 ? distorted.y : between(-5000, 5000),
            width: random() < 0.5 ? distorted.width : between(1, 6000),
            height: random() < 0.5 ? distorted.height : between(1, 6000),
          });
        }
      } else if (roll < 0.55) {
        // Metadata this version cannot read: a newer version, or a damaged record.
        const broken = random() < 0.5 ? { ...sheetMeta(1), v: 2 } : { v: 1, kind: "sheet" };
        scene.push({
          ...sheetElement(id, sheetMeta(1)),
          width: between(1, 500),
          customData: { triya: broken },
        });
      } else {
        scene.push({
          ...shapeElement(
            id,
            between(-5000, 5000),
            between(-5000, 5000),
            between(0, 900),
            between(0, 900),
          ),
          type: pick(TYPES),
          angle: between(-3, 3),
          name: random() < 0.3 ? "a name" : null,
          customData: random() < 0.3 ? { note: "user data" } : undefined,
        });
      }
    }
    return { scene, settled };
  }

  it("is idempotent, and leaves elements without readable metadata untouched", () => {
    for (let seed = 1; seed <= 400; seed += 1) {
      const { scene, settled } = randomScene(seed);
      const context = { settledSheets: settled };
      const once = reconcile(scene, context);
      const twice = reconcile(once.elements, context);
      const label = `scene ${seed}`;

      expect(twice.changed, label).toBe(false);
      expect(twice.elements, label).toBe(once.elements);
      // Also with nothing remembered, as on the next run after the scene has settled.
      expect(reconcile(once.elements).changed, label).toBe(false);

      expect(once.elements.length, label).toBe(scene.length);
      scene.forEach((element, index) => {
        const isLiveSheet = readSheetMeta(element) !== undefined && element.isDeleted !== true;
        if (!isLiveSheet) expect(once.elements[index], label).toBe(element);
      });

      // What a reconciled scene looks like: every sheet has its paper's shape, is at least
      // paper-sized, upright, rightly named, and has an order of its own.
      const sheets = findSheets(once.elements);
      expect(new Set(sheets.map((sheet) => sheet.meta.order)).size, label).toBe(sheets.length);
      for (const { element, meta, number } of sheets) {
        const paper = sheetPaper(meta);
        expect(element.width / element.height, label).toBeCloseTo(paper.width / paper.height, 6);
        expect(element.width, label).toBeGreaterThanOrEqual(paper.width - 0.01);
        expect(element.angle ?? 0, label).toBe(0);
        expect(element.name, label).toMatch(new RegExp(`^Sheet ${number} — `));
      }
    }
  });
});
