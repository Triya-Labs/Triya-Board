import { describe, expect, it } from "vitest";
import type { SceneElement } from "@/core/sheets";
import { findSheets, paperSize } from "@/core/sheets";
import { readTriyaMeta, SHEET_ORIENTATIONS, SHEET_SIZES } from "@/core/triyaMeta";
import type { ReconcileContext } from "./reconcile";
import { reconcile } from "./reconcile";
import { addSheet, moveSheet, removeSheet } from "./sheetOps";
import {
  fakeMeasure,
  randomSource,
  shapeElement,
  sheetElement,
  sheetMeta,
  stripContext,
  stripFields,
} from "./testSupport";
import { stripElementId } from "./titleStrip";

const A3 = paperSize("A3", "landscape");

type AnyElement = SceneElement & { readonly [key: string]: unknown };

const context = (changes: Parameters<typeof stripContext>[0] = {}): ReconcileContext => ({
  strip: stripContext(changes),
});

const isStripPart = (element: SceneElement) => readTriyaMeta(element)?.kind === "titleStrip";
const stripOf = (elements: readonly SceneElement[], sheetId: string) =>
  elements.filter((element) => {
    const meta = readTriyaMeta(element);
    return meta?.kind === "titleStrip" && meta.sheetId === sheetId;
  });
const part = (elements: readonly SceneElement[], sheetId: string, name: string): AnyElement => {
  const found = elements.find((element) => element.id === stripElementId(sheetId, name));
  if (!found) throw new Error(`Sheet ${sheetId} has no strip part ${name}`);
  return found as AnyElement;
};
const text = (elements: readonly SceneElement[], sheetId: string, name: string) =>
  part(elements, sheetId, name).text;

/** Two sheets with their strips, as the reconciler leaves them. */
function board(known: ReconcileContext = context()): readonly SceneElement[] {
  return reconcile(
    [
      shapeElement("pump", 300, 300),
      sheetElement("a", sheetMeta(1)),
      sheetElement("b", sheetMeta(2, "A4", "portrait"), { x: 3000 }),
    ],
    known,
  ).elements;
}

/** The elements that are not the same objects in the two scenes, by id. */
function changedIds(before: readonly SceneElement[], after: readonly SceneElement[]): string[] {
  const old = new Map(before.map((element) => [element.id, element]));
  const changed = after.filter((element) => old.get(element.id) !== element).map((e) => e.id);
  const gone = before.filter((element) => !after.some((other) => other.id === element.id));
  return [...changed, ...gone.map((element) => `gone ${element.id}`)];
}

describe("the strip rule: making strips (TTL-1, TTL-2)", () => {
  it("gives every sheet a strip, filled in, on top of the drawing", () => {
    const scene = board();
    expect(scene.slice(0, 3).map((element) => element.id)).toEqual(["pump", "a", "b"]);
    expect(scene.slice(3).every(isStripPart)).toBe(true);
    expect(stripOf(scene, "a").length).toBeGreaterThan(10);
    expect(stripOf(scene, "b").length).toBe(stripOf(scene, "a").length);
    expect(text(scene, "a", "field:title")).toBe("Strainer arrangement");
    expect(text(scene, "a", "field:sheet")).toBe("1 of 2");
    expect(text(scene, "b", "field:sheet")).toBe("2 of 2");
  });

  it("lays each strip out on its own sheet, at that sheet's scale", () => {
    const scene = reconcile(
      [sheetElement("a", sheetMeta(1)), sheetElement("b", sheetMeta(2), { x: 9000, scale: 2 })],
      context(),
    ).elements;
    const a = part(scene, "a", "frame");
    const b = part(scene, "b", "frame");
    expect(b.height).toBeCloseTo(a.height * 2, 6);
    expect(b.x).toBeGreaterThan(9000);
    expect(b.x + b.width).toBeLessThan(9000 + A3.width * 2);
  });

  it("shows the revision table on Sheet 1 only", () => {
    const scene = board(context({ variant: "minimal-with-revisions" }));
    const table = (sheetId: string) =>
      stripOf(scene, sheetId).filter((element) => element.id.includes(":strip:rev:"));
    expect(table("a").length).toBeGreaterThan(0);
    expect(table("b")).toEqual([]);
  });

  it("makes no strip for the variant none", () => {
    expect(board(context({ variant: "none" })).filter(isStripPart)).toEqual([]);
  });

  it("gives a sheet made from a PDF page no strip, but counts it as a sheet", () => {
    const pdf = sheetElement("p", { ...sheetMeta(2), source: "pdf" }, { x: 3000 });
    const scene = reconcile([sheetElement("a", sheetMeta(1)), pdf], context()).elements;
    expect(stripOf(scene, "p")).toEqual([]);
    expect(text(scene, "a", "field:sheet")).toBe("1 of 2");
  });
});

describe("the strip rule: keeping strips in order", () => {
  it("is idempotent: a board that is in order is returned as the very same array", () => {
    for (const variant of ["none", "minimal", "minimal-with-revisions"] as const) {
      const known = context({ variant });
      const scene = board(known);
      const again = reconcile(scene, known);
      expect(again.changed, variant).toBe(false);
      expect(again.elements, variant).toBe(scene);
    }
  });

  it("changes only the title's text element when the title changes", () => {
    const scene = board();
    const next = reconcile(scene, context({ fields: stripFields({ title: "Valve chamber" }) }));
    expect(next.changed).toBe(true);
    expect(changedIds(scene, next.elements)).toEqual([
      stripElementId("a", "field:title"),
      stripElementId("b", "field:title"),
    ]);
    expect(text(next.elements, "a", "field:title")).toBe("Valve chamber");
    expect(next.elements.map((element) => element.id)).toEqual(scene.map((e) => e.id));
  });

  it("changes only the field that changed, for each of number, project, author and date", () => {
    const cases = [
      ["number", { number: "SK-002" }],
      ["project", { project: "Intake works" }],
      ["author", { author: "A. Rao" }],
      ["date", { date: "2026-12-06" }],
      ["revision", { revision: "B" }],
    ] as const;
    const scene = board();
    for (const [field, change] of cases) {
      const next = reconcile(scene, context({ fields: stripFields(change) })).elements;
      expect(changedIds(scene, next), field).toEqual([
        stripElementId("a", `field:${field}`),
        stripElementId("b", `field:${field}`),
      ]);
    }
  });

  it("keeps a changed part's other data, such as what Excalidraw added to it", () => {
    const scene = board().map((element) =>
      isStripPart(element) ? { ...element, seed: 7, version: 3, index: "a4" } : element,
    );
    const next = reconcile(scene, context({ fields: stripFields({ title: "Valve chamber" }) }));
    const title = part(next.elements, "a", "field:title");
    expect([title.seed, title.version, title.index]).toEqual([7, 3, "a4"]);
    // And a part that is right is not touched for carrying it.
    expect(part(next.elements, "a", "frame")).toBe(part(scene, "a", "frame"));
  });

  it("follows its sheet when the sheet moves or is resized", () => {
    const scene = board();
    const moved = scene.map((element) =>
      element.id === "a" ? { ...element, x: element.x + 500, y: element.y - 200 } : element,
    );
    const next = reconcile(moved, context()).elements;
    const before = part(scene, "a", "frame");
    const after = part(next, "a", "frame");
    expect(after.x - before.x).toBeCloseTo(500, 6);
    expect(after.y - before.y).toBeCloseTo(-200, 6);
    expect(part(next, "b", "frame")).toBe(part(scene, "b", "frame"));

    const larger = scene.map((element) =>
      element.id === "a" ? { ...element, width: A3.width * 2, height: A3.height * 2 } : element,
    );
    const resized = reconcile(larger, context()).elements;
    expect(part(resized, "a", "frame").height).toBeCloseTo(before.height * 2, 6);
    expect(part(resized, "a", "field:title").fontSize).toBeCloseTo(
      (part(scene, "a", "field:title").fontSize ?? 0) * 2,
      6,
    );
  });

  it('updates "Sheet X of Y" on every sheet when the order changes', () => {
    const scene = board();
    const next = moveSheet(scene, "b", -1, context());
    expect(text(next, "b", "field:sheet")).toBe("1 of 2");
    expect(text(next, "a", "field:sheet")).toBe("2 of 2");
    // Nothing else of the strips changed: the two sheets and their two sheet fields.
    expect(changedIds(scene, next).sort()).toEqual(
      ["a", "b", stripElementId("a", "field:sheet"), stripElementId("b", "field:sheet")].sort(),
    );
  });

  it("moves the revision table to the sheet that becomes Sheet 1", () => {
    const known = context({ variant: "minimal-with-revisions" });
    const next = moveSheet(board(known), "b", -1, known);
    const hasTable = (sheetId: string) =>
      next.some((element) => element.id === stripElementId(sheetId, "rev:frame"));
    expect([hasTable("a"), hasTable("b")]).toEqual([false, true]);
  });

  it("closes up when a field loses its value, and opens again when it has one", () => {
    const scene = board();
    const without = reconcile(scene, context({ fields: stripFields({ number: null }) })).elements;
    expect(without.some((e) => e.id === stripElementId("a", "field:number"))).toBe(false);
    expect(without.some((e) => e.id === stripElementId("a", "rule:number"))).toBe(false);
    const back = reconcile(without, context()).elements;
    expect(text(back, "a", "field:number")).toBe("SK-001");
    expect(reconcile(back, context()).changed).toBe(false);
  });

  it("removes the strips when the variant becomes none, and makes them again for minimal", () => {
    const scene = board();
    const none = reconcile(scene, context({ variant: "none" })).elements;
    expect(none.map((element) => element.id)).toEqual(["pump", "a", "b"]);
    const again = reconcile(none, context()).elements;
    expect(again.map((element) => element.id)).toEqual(scene.map((element) => element.id));
  });

  it("gives a new sheet its strip in the same step, and takes it away with the sheet", () => {
    const known = context();
    const scene = board(known);
    const added = addSheet(
      scene,
      { id: "c", size: "A3", orientation: "landscape", rect: { x: 6000, y: 0, ...A3 } },
      known,
    );
    expect(text(added, "c", "field:sheet")).toBe("3 of 3");
    expect(text(added, "a", "field:sheet")).toBe("1 of 3");
    expect(reconcile(added, known).changed).toBe(false);

    const removed = removeSheet(added, "c", known);
    expect(stripOf(removed, "c")).toEqual([]);
    expect(text(removed, "a", "field:sheet")).toBe("1 of 2");
    expect(removed.map((element) => element.id)).toEqual(scene.map((element) => element.id));
  });
});

describe("the strip rule: what the user did to a strip is put right", () => {
  it("reverts a part that was unlocked, moved, retyped or restyled", () => {
    const scene = board();
    const id = stripElementId("a", "field:title");
    const edits: Record<string, unknown>[] = [
      { locked: false },
      { x: 10, y: 10 },
      { text: "Not the title", originalText: "Not the title", width: 80 },
      { strokeColor: "#e03131", fontSize: 40 },
      { groupIds: [] },
      { frameId: null },
      { angle: 1 },
    ];
    for (const edit of edits) {
      const edited = scene.map((element) =>
        element.id === id ? { ...element, ...edit } : element,
      );
      const next = reconcile(edited, context());
      expect(next.changed, JSON.stringify(edit)).toBe(true);
      expect(part(next.elements, "a", "field:title"), JSON.stringify(edit)).toEqual(
        part(scene, "a", "field:title"),
      );
      expect(changedIds(edited, next.elements), JSON.stringify(edit)).toEqual([id]);
    }
  });

  it("makes a part again that was deleted", () => {
    const scene = board();
    const id = stripElementId("b", "frame");
    const next = reconcile(
      scene.filter((element) => element.id !== id),
      context(),
    ).elements;
    expect(part(next, "b", "frame")).toEqual(part(scene, "b", "frame"));
  });

  it("removes copies of strip parts, which a pasted or duplicated sheet brings along", () => {
    const scene = board();
    const copies = stripOf(scene, "a").map((element, index) => ({
      ...element,
      id: `copy-${index}`,
      frameId: "c",
    }));
    const copiedSheet = sheetElement("c", sheetMeta(3), { x: 6000 });
    const next = reconcile([...scene, ...copies, copiedSheet], context()).elements;
    expect(next.filter((element) => element.id.startsWith("copy-"))).toEqual([]);
    // The copied sheet has a strip of its own instead.
    expect(text(next, "c", "field:sheet")).toBe("3 of 3");
    expect(part(next, "c", "frame").frameId).toBe("c");
  });

  it("removes the strip of a sheet that is gone", () => {
    const scene = board().filter((element) => element.id !== "b");
    const next = reconcile(scene, context()).elements;
    expect(stripOf(next, "b")).toEqual([]);
    expect(text(next, "a", "field:sheet")).toBe("1 of 1");
  });

  it("never touches a user's element, also one drawn over the strip", () => {
    const scene = board();
    const frame = part(scene, "a", "frame");
    const note = shapeElement("note", frame.x + 5, frame.y + 5, 50, 20, { frameId: "a" });
    const mine = {
      ...shapeElement("mine", 0, 0),
      customData: { triya: { v: 2, kind: "titleStrip" } },
    };
    const next = reconcile([...scene, note, mine], context({ variant: "none" })).elements;
    expect(next).toContain(note);
    expect(next).toContain(mine);
  });
});

describe("the strip rule: before the board's data is known", () => {
  it("leaves the strips exactly as they are", () => {
    const scene = board();
    expect(reconcile(scene).changed).toBe(false);
    expect(reconcile(scene, { strip: undefined }).elements).toBe(scene);
  });

  it("still removes parts that belong to no sheet", () => {
    const scene = board().filter((element) => element.id !== "b");
    const next = reconcile(scene).elements;
    expect(stripOf(next, "b")).toEqual([]);
    expect(stripOf(next, "a")).toEqual(stripOf(scene, "a"));
  });

  it("waits while the text cannot be measured, and changes nothing meanwhile", () => {
    const scene = board();
    const waiting = context({
      measure: () => undefined,
      fields: stripFields({ title: "Valve chamber" }),
    });
    expect(reconcile(scene, waiting).changed).toBe(false);
    // A font that has arrived for some of the text only is still not enough.
    const partly = context({
      measure: (value, size) => (value.includes("Valve") ? undefined : fakeMeasure(value, size)),
      fields: stripFields({ title: "Valve chamber" }),
    });
    expect(reconcile(scene, partly).changed).toBe(false);
  });
});

/**
 * The property test (ARCHITECTURE §6.4) with strips: on any scene, with any strip data,
 * reconciling the result of a reconciliation changes nothing, user elements come through
 * untouched, and every sheet has exactly the strip it should have. 300 scenes from a fixed seed.
 */
describe("the strip rule: properties", () => {
  const VARIANTS = ["none", "minimal", "minimal-with-revisions"] as const;

  it("is idempotent on any scene, and every strip part is where its sheet is", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const random = randomSource(seed);
      const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
      const between = (low: number, high: number) => low + random() * (high - low);
      const label = `scene ${seed}`;

      const known = context({
        variant: pick(VARIANTS),
        fields: stripFields({
          project: random() < 0.3 ? null : "P".repeat(Math.floor(between(1, 90))),
          title: "Title word ".repeat(Math.floor(between(1, 30))),
          number: random() < 0.3 ? null : "N".repeat(Math.floor(between(1, 40))),
          author: random() < 0.3 ? null : "Author Name",
        }),
        revisions: Array.from({ length: Math.floor(between(0, 12)) }, (_, index) => ({
          label: `R${index}`,
          date: "2026-12-05",
          description: "Description ".repeat(Math.floor(between(1, 20))),
        })),
      });

      // A scene in some disorder, with strips left over from another state of the board.
      const start: SceneElement[] = [];
      const count = Math.floor(between(0, 9));
      for (let index = 0; index < count; index += 1) {
        if (random() < 0.5) {
          start.push(
            sheetElement(
              `s${index}`,
              sheetMeta(Math.floor(between(0, 5)), pick(SHEET_SIZES), pick(SHEET_ORIENTATIONS)),
              { x: between(-9000, 9000), y: between(-9000, 9000), scale: between(0.5, 3) },
            ),
          );
        } else {
          start.push(shapeElement(`u${index}`, between(-9000, 9000), between(-9000, 9000)));
        }
      }
      const earlier = reconcile(start, context({ variant: pick(VARIANTS) })).elements;
      const scene = earlier
        .filter((element) => !(isStripPart(element) && random() < 0.2))
        .map((element) =>
          isStripPart(element) && random() < 0.2
            ? { ...element, x: element.x + 3, locked: false }
            : element,
        );

      const once = reconcile(scene, known);
      const twice = reconcile(once.elements, known);
      expect(twice.changed, label).toBe(false);
      expect(twice.elements, label).toBe(once.elements);

      for (const element of scene) {
        if (element.id.startsWith("u")) expect(once.elements, label).toContain(element);
      }
      const sheets = findSheets(once.elements);
      for (const { element } of sheets) {
        const own = stripOf(once.elements, element.id);
        expect(own.length === 0, label).toBe(known.strip?.variant === "none");
        for (const piece of own) {
          expect(piece.locked, label).toBe(true);
          expect(piece.frameId, label).toBe(element.id);
          expect(piece.x, label).toBeGreaterThanOrEqual(element.x);
          expect(piece.y, label).toBeGreaterThanOrEqual(element.y);
          expect(piece.x + piece.width, label).toBeLessThanOrEqual(
            element.x + element.width + 1e-6,
          );
          expect(piece.y + piece.height, label).toBeLessThanOrEqual(
            element.y + element.height + 1e-6,
          );
        }
      }
      const stripParts = once.elements.filter(isStripPart);
      expect(new Set(stripParts.map((element) => element.id)).size, label).toBe(stripParts.length);
    }
  });
});
