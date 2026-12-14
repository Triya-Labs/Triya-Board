import { describe, expect, it } from "vitest";
import {
  ANNOTATION_TEXT_SIZE,
  BALLOON_DIAMETER_UNITS,
  LEADER_TEXT_GAP_UNITS,
  REVCLOUD_SCALLOP_UNITS,
} from "@/core/limits";
import type { Rect, SceneElement } from "@/core/sheets";
import { FONT_FAMILY_CLEAN, ROUGHNESS_CLEAN } from "@/core/style";
import { balloonRule, leaderRule, revisionCloudRule } from "./annotationRules";
import type { AnnotationElement, AnnotationOptions } from "./annotations";
import {
  balloonDiameter,
  balloonElements,
  cloudBulge,
  cloudMatches,
  cloudRectangle,
  dimensionElements,
  findBalloons,
  leaderElements,
  nextBalloonNumber,
  renumberBalloons,
  renumberCount,
  revisionCloudElement,
  revisionCloudShape,
  sheetAround,
} from "./annotations";
import { reconcile } from "./reconcile";
import { fakeMeasure, randomSource, shapeElement, sheetElement, sheetMeta } from "./testSupport";

function ids(prefix = "id"): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `${prefix}${next}`;
  };
}

const options = (more: Partial<AnnotationOptions> = {}): AnnotationOptions => ({
  style: { strokeColor: "#1971c2" },
  measure: fakeMeasure,
  newId: ids(),
  ...more,
});

/** The scallops of a cloud's outline: each is drawn with eight points. */
const scallops = (points: readonly unknown[]) => (points.length - 1) / 8;

/** The length of each scallop's chord: from one meeting point of two arcs to the next. */
function chordLengths(shape: { points: readonly (readonly [number, number])[] }): number[] {
  const corners = shape.points.filter((_, index) => index % 8 === 0);
  return corners.slice(1).map((point, index) => {
    const previous = corners[index] as readonly [number, number];
    return Math.hypot(point[0] - previous[0], point[1] - previous[1]);
  });
}

describe("revision cloud: the outline", () => {
  const sizes: Rect[] = [
    { x: 0, y: 0, width: 40, height: 40 },
    { x: 10, y: -20, width: 100, height: 60 },
    { x: -300, y: 120, width: 413, height: 97 },
    { x: 0, y: 0, width: 1200, height: 800 },
    { x: 5.5, y: 7.25, width: 3001, height: 41 },
  ];

  it.each(sizes)(
    "is closed, starts on the rectangle's corner and reaches the bulge beyond it on every side (%o)",
    (rect) => {
      const shape = revisionCloudShape(rect);
      expect(shape.points[0]).toEqual([0, 0]);
      expect(shape.points.at(-1)).toEqual([0, 0]);
      expect(shape.x).toBe(rect.x);
      expect(shape.y).toBe(rect.y);
      const bulge = cloudBulge();
      expect(shape.width).toBeCloseTo(rect.width + 2 * bulge, 9);
      expect(shape.height).toBeCloseTo(rect.height + 2 * bulge, 9);
      const xs = shape.points.map(([x]) => x);
      const ys = shape.points.map(([, y]) => y);
      expect(Math.min(...xs)).toBeCloseTo(-bulge, 9);
      expect(Math.max(...xs)).toBeCloseTo(rect.width + bulge, 9);
      expect(Math.min(...ys)).toBeCloseTo(-bulge, 9);
      expect(Math.max(...ys)).toBeCloseTo(rect.height + bulge, 9);
    },
  );

  it.each(sizes)(
    "has scallops of about the same size whatever the size of the cloud (%o)",
    (rect) => {
      for (const length of chordLengths(revisionCloudShape(rect))) {
        // A whole number of scallops per edge: each within a third of the set length either way.
        expect(length).toBeGreaterThanOrEqual(REVCLOUD_SCALLOP_UNITS * (2 / 3) - 1e-9);
        expect(length).toBeLessThanOrEqual(REVCLOUD_SCALLOP_UNITS * 1.5 + 1e-9);
      }
    },
  );

  it("gives the scallop count in proportion to the edges: twice as wide, about twice as many along it", () => {
    const narrow = revisionCloudShape({ x: 0, y: 0, width: 400, height: 40 });
    const wide = revisionCloudShape({ x: 0, y: 0, width: 800, height: 40 });
    // Two long edges of 10 and 20 scallops, and the two short ends of one each.
    expect(scallops(narrow.points)).toBe(22);
    expect(scallops(wide.points)).toBe(42);
    expect(chordLengths(wide)[0]).toBeCloseTo(chordLengths(narrow)[0] ?? 0, 9);
  });

  it("is the same for the same rectangle, and stable when read back from its own outline", () => {
    for (const rect of sizes) {
      const shape = revisionCloudShape(rect);
      expect(revisionCloudShape(rect)).toEqual(shape);
      const element = { id: "c", type: "line", ...shape } as SceneElement;
      const back = cloudRectangle(element);
      expect(back.x).toBeCloseTo(rect.x, 6);
      expect(back.y).toBeCloseTo(rect.y, 6);
      expect(back.width).toBeCloseTo(Math.max(rect.width, REVCLOUD_SCALLOP_UNITS), 6);
      expect(back.height).toBeCloseTo(Math.max(rect.height, REVCLOUD_SCALLOP_UNITS), 6);
      expect(cloudMatches(element, revisionCloudShape(back))).toBe(true);
    }
  });

  it("takes a rectangle smaller than one scallop as one scallop", () => {
    const shape = revisionCloudShape({ x: 0, y: 0, width: 3, height: 0 });
    expect(scallops(shape.points)).toBe(4);
    expect(shape.width).toBeCloseTo(REVCLOUD_SCALLOP_UNITS + 2 * cloudBulge(), 9);
  });

  it("is a closed line in the clean style, in the board's stroke colour, tagged as a cloud", () => {
    const cloud = revisionCloudElement({ x: 0, y: 0, width: 200, height: 100 }, options());
    expect(cloud).toMatchObject({
      type: "line",
      roughness: ROUGHNESS_CLEAN,
      strokeColor: "#1971c2",
      backgroundColor: "transparent",
      customData: { triya: { v: 1, kind: "revcloud" } },
    });
  });
});

describe("revision cloud: the rule", () => {
  const cloud = (rect: Rect) =>
    revisionCloudElement(rect, options()) as AnnotationElement & {
      points: [number, number][];
    };

  it("leaves a cloud alone that has its outline", () => {
    const scene = [cloud({ x: 0, y: 0, width: 300, height: 120 })];
    expect(revisionCloudRule.apply(scene, {})).toBe(scene);
  });

  it("draws the scallops of a stretched cloud again at their own size", () => {
    const original = cloud({ x: 0, y: 0, width: 300, height: 120 });
    // What Excalidraw does when the cloud is dragged out to twice its width: every point's x is
    // doubled, and every scallop with it.
    const stretched = {
      ...original,
      width: original.width * 2,
      points: original.points.map(([x = 0, y = 0]) => [x * 2, y] as [number, number]),
    };
    const [fixed] = revisionCloudRule.apply([stretched], {});
    if (!fixed) throw new Error("The cloud is gone");
    const rect = cloudRectangle(stretched);
    expect(fixed).toMatchObject(revisionCloudShape(rect));
    expect(scallops(fixed.points ?? [])).toBeGreaterThan(scallops(original.points) * 1.5);
    for (const length of chordLengths(fixed as never)) {
      expect(length).toBeGreaterThanOrEqual(REVCLOUD_SCALLOP_UNITS * (2 / 3) - 1e-9);
      expect(length).toBeLessThanOrEqual(REVCLOUD_SCALLOP_UNITS * 1.5 + 1e-9);
    }
    // Its other fields are its own.
    expect(fixed.id).toBe(original.id);
    expect(revisionCloudRule.apply([fixed], {})).toEqual([fixed]);
  });

  it("does not touch a line that is not a cloud", () => {
    const line = {
      ...shapeElement("l", 0, 0),
      type: "line",
      points: [
        [0, 0],
        [5, 9],
      ],
    };
    const scene = [line];
    expect(revisionCloudRule.apply(scene, {})).toBe(scene);
  });
});

describe("dimension line", () => {
  it("is an arrow with heads at both ends and an empty label bound to it, on the middle", () => {
    const made = dimensionElements([100, 50], [400, 50], options());
    if (!made) throw new Error("Nothing was made");
    const [arrow, label] = made;
    expect(arrow).toMatchObject({
      type: "arrow",
      x: 100,
      y: 50,
      width: 300,
      height: 0,
      points: [
        [0, 0],
        [300, 0],
      ],
      startArrowhead: "arrow",
      endArrowhead: "arrow",
      roughness: ROUGHNESS_CLEAN,
      strokeColor: "#1971c2",
      boundElements: [{ type: "text", id: label?.id }],
      customData: { triya: { v: 1, kind: "dimension", role: "line" } },
    });
    expect(label).toMatchObject({
      type: "text",
      text: "",
      containerId: arrow?.id,
      fontFamily: FONT_FAMILY_CLEAN,
      fontSize: ANNOTATION_TEXT_SIZE,
      textAlign: "center",
      verticalAlign: "middle",
      x: 250,
    });
    // Nothing is measured: the label is empty until the user types the value (PRD principle 5).
    expect(label?.height).toBeGreaterThan(0);
  });

  it("waits while the font cannot be measured", () => {
    expect(dimensionElements([0, 0], [10, 0], options({ measure: () => undefined }))).toBe(
      undefined,
    );
  });

  it("belongs to the sheet it was drawn on, label and all", () => {
    const made = dimensionElements([0, 0], [10, 0], options({ frameId: "sheet" })) ?? [];
    expect(made.map((element) => element.frameId)).toEqual(["sheet", "sheet"]);
  });
});

describe("leader", () => {
  it("is an arrow with its head at the target, grouped with an empty note beyond the tail", () => {
    const [arrow, note] = leaderElements([0, 0], [100, -50], options()) ?? [];
    expect(arrow).toMatchObject({
      type: "arrow",
      x: 0,
      y: 0,
      points: [
        [0, 0],
        [100, -50],
      ],
      startArrowhead: "arrow",
      endArrowhead: null,
      customData: { triya: { kind: "leader", role: "arrow" } },
    });
    expect(note).toMatchObject({
      type: "text",
      text: "",
      containerId: null,
      textAlign: "left",
      x: 100 + LEADER_TEXT_GAP_UNITS,
      customData: { triya: { kind: "leader", role: "note" } },
    });
    expect(note?.groupIds).toEqual(arrow?.groupIds);
    expect(arrow?.groupIds).toHaveLength(1);
    // Centred on the tail.
    expect((note?.y ?? 0) + (note?.height ?? 0) / 2).toBeCloseTo(-50, 9);
  });

  it("puts the note on the left of a tail that is left of the target, ending at the gap", () => {
    const [, note] = leaderElements([0, 0], [-100, 20], options()) ?? [];
    expect(note?.textAlign).toBe("right");
    expect((note?.x ?? 0) + (note?.width ?? 0)).toBeCloseTo(-100 - LEADER_TEXT_GAP_UNITS, 9);
  });

  it("keeps the note beside the tail when the note has grown or the arrow has moved", () => {
    const [arrow, note] = leaderElements([0, 0], [-100, 20], options()) ?? [];
    if (!arrow || !note) throw new Error("Nothing was made");
    // The user typed: the note is wider, and still starts where it started.
    const typed = { ...note, width: 80, text: "Weld", originalText: "Weld" };
    const [, placed] = leaderRule.apply([arrow, typed], {});
    expect((placed?.x ?? 0) + 80).toBeCloseTo(-100 - LEADER_TEXT_GAP_UNITS, 9);
    // Idempotent.
    const once = leaderRule.apply([arrow, typed], {});
    expect(leaderRule.apply(once, {})).toBe(once);
    // A note on its own, out of its group, is left alone.
    const loose = { ...typed, groupIds: [] };
    const scene = [arrow, loose];
    expect(leaderRule.apply(scene, {})).toBe(scene);
  });
});

describe("numbered balloon", () => {
  it("is a circle with its number as bound text, centred on the place", () => {
    const [circle, label] = balloonElements([100, 100], 3, options()) ?? [];
    expect(circle).toMatchObject({
      type: "ellipse",
      width: BALLOON_DIAMETER_UNITS,
      height: BALLOON_DIAMETER_UNITS,
      x: 100 - BALLOON_DIAMETER_UNITS / 2,
      y: 100 - BALLOON_DIAMETER_UNITS / 2,
      boundElements: [{ type: "text", id: label?.id }],
      customData: { triya: { v: 1, kind: "balloon", n: 3 } },
    });
    expect(label).toMatchObject({ type: "text", text: "3", containerId: circle?.id });
    expect((label?.x ?? 0) + (label?.width ?? 0) / 2).toBeCloseTo(100, 9);
  });

  it("grows for a number that would not fit", () => {
    expect(balloonDiameter(10)).toBe(BALLOON_DIAMETER_UNITS);
    const wide = balloonDiameter(60);
    expect(Math.round((wide / 2) * Math.SQRT2) - 10).toBeGreaterThanOrEqual(60);
  });
});

describe("balloon numbering", () => {
  /** Balloons placed one after another, as the tool places them. */
  let batch = 0;
  function placed(count: number, start: SceneElement[] = []): SceneElement[] {
    batch += 1;
    const newId = ids(`b${batch}-`);
    let scene = [...start];
    for (let index = 0; index < count; index += 1) {
      const n = nextBalloonNumber(scene);
      scene = [...scene, ...(balloonElements([index * 60, 0], n, options({ newId })) ?? [])];
    }
    return scene;
  }
  const numbers = (scene: readonly SceneElement[]) =>
    findBalloons(scene).map((balloon) => [
      balloon.tag.n,
      (balloon.label as { text?: string } | undefined)?.text,
    ]);
  const without = (scene: readonly SceneElement[], n: number) => {
    const gone = findBalloons(scene).find((balloon) => balloon.tag.n === n);
    return scene.filter(
      (element) => element.id !== gone?.circle.id && element.id !== gone?.label?.id,
    );
  };

  it("numbers balloons 1, 2, 3 in the order they are placed", () => {
    expect(numbers(placed(3))).toEqual([
      [1, "1"],
      [2, "2"],
      [3, "3"],
    ]);
    expect(nextBalloonNumber([])).toBe(1);
  });

  it("leaves a gap where one was deleted, and carries on from the highest", () => {
    const scene = placed(1, without(placed(3), 2));
    expect(numbers(scene)).toEqual([
      [1, "1"],
      [3, "3"],
      [4, "4"],
    ]);
    // The reconciler leaves the gap.
    expect(reconcile(scene, { measure: fakeMeasure }).changed).toBe(false);
  });

  it("closes the gaps on Renumber, in the order of the numbers", () => {
    const scene = placed(1, without(placed(3), 2));
    const renumbered = renumberBalloons(scene, fakeMeasure);
    expect(numbers(renumbered)).toEqual([
      [1, "1"],
      [2, "2"],
      [3, "3"],
    ]);
    // Text and circle stay centred on the same place.
    const before = findBalloons(scene)[2];
    const after = findBalloons(renumbered)[2];
    expect((after?.label?.x ?? 0) + (after?.label?.width ?? 0) / 2).toBeCloseTo(
      (before?.circle.x ?? 0) + (before?.circle.width ?? 0) / 2,
      9,
    );
    // Nothing to do: the very same array.
    expect(renumberBalloons(renumbered, fakeMeasure)).toBe(renumbered);
    expect(renumberCount(renumbered)).toBe(0);
    expect(reconcile(renumbered, { measure: fakeMeasure }).changed).toBe(false);
  });

  it("counts the balloons Renumber would change, as the tool says next to it (UI-7)", () => {
    expect(renumberCount([])).toBe(0);
    expect(renumberCount(placed(3))).toBe(0);
    // 1, 3, 4: two of them change.
    expect(renumberCount(placed(1, without(placed(3), 2)))).toBe(2);
    // 2, 3: both change.
    expect(renumberCount(without(placed(3), 1))).toBe(2);
  });

  it("leaves a balloon whose text was typed over alone, and marks it as set by hand", () => {
    const scene = placed(3);
    const label = findBalloons(scene)[0]?.label;
    const typed = scene.map((element) =>
      element.id === label?.id ? { ...element, text: "7A", originalText: "7A" } : element,
    );
    const once = balloonRule.apply(typed, { measure: fakeMeasure });
    expect(findBalloons(once)[0]?.tag.role).toBe("manual");
    expect(balloonRule.apply(once, { measure: fakeMeasure })).toBe(once);
    // Renumbering passes it by: with 2 deleted, 3 becomes the first of those that count.
    const gapped = without(once, 2);
    expect(numbers(renumberBalloons(gapped, fakeMeasure))).toEqual([
      [1, "7A"],
      [1, "1"],
    ]);
    // Typed back to its number, it follows its number again.
    const back = once.map((element) =>
      element.id === label?.id ? { ...element, text: "1", originalText: "1" } : element,
    );
    expect(findBalloons(balloonRule.apply(back, {}))[0]?.tag.role).toBeUndefined();
  });

  it("gives a pasted copy of a balloon the next number, and leaves the original its own", () => {
    const scene = placed(3);
    const original = findBalloons(scene)[1];
    if (!original?.label) throw new Error("No balloon 2");
    // A copy, as Excalidraw pastes one: new ids, same metadata and text, on top.
    const copy = [
      { ...original.circle, id: "copy", boundElements: [{ type: "text", id: "copy-label" }] },
      { ...original.label, id: "copy-label", containerId: "copy" },
    ];
    const pasted = [...scene, ...copy];
    const result = reconcile(pasted, { measure: fakeMeasure });
    expect(numbers(result.elements)).toEqual([
      [1, "1"],
      [2, "2"],
      [3, "3"],
      [4, "4"],
    ]);
    expect(findBalloons(result.elements)[3]?.circle.id).toBe("copy");
    // Without a way to measure, it waits.
    expect(reconcile(pasted, {}).changed).toBe(false);
  });
});

describe("placing", () => {
  it("puts an annotation on the sheet that holds it wholly, and on none otherwise", () => {
    const sheet = sheetElement("s", sheetMeta(1, "A4", "landscape"), { x: 0, y: 0 });
    const scene = [sheet];
    expect(sheetAround(scene, { x: 10, y: 10, width: 100, height: 100 })).toBe("s");
    expect(sheetAround(scene, { x: -10, y: 10, width: 100, height: 100 })).toBeNull();
    expect(sheetAround([], { x: 10, y: 10, width: 1, height: 1 })).toBeNull();
  });
});

describe("reconcile: annotations", () => {
  /** A scene with all four kinds, some of them in need of the rules, at random. */
  function randomScene(seed: number): SceneElement[] {
    const random = randomSource(seed);
    const between = (low: number, high: number) => low + random() * (high - low);
    const newId = ids(`s${seed}-`);
    const opts = options({ newId });
    const scene: SceneElement[] = [
      sheetElement(`sheet${seed}`, sheetMeta(1), { x: between(-500, 500), y: 0 }),
    ];
    const count = Math.floor(between(1, 12));
    for (let index = 0; index < count; index += 1) {
      const roll = random();
      const at: [number, number] = [between(-2000, 2000), between(-2000, 2000)];
      const to: [number, number] = [at[0] + between(-400, 400), at[1] + between(-400, 400)];
      if (roll < 0.25) {
        scene.push(...(dimensionElements(at, to, opts) ?? []));
      } else if (roll < 0.5) {
        const made = leaderElements(at, to, opts) ?? [];
        // Some notes were typed into, and are wider than when they were made.
        scene.push(
          ...made.map((element) =>
            element.type === "text" && random() < 0.5
              ? { ...element, width: between(10, 200), text: "Note", originalText: "Note" }
              : element,
          ),
        );
      } else if (roll < 0.75) {
        const cloud = revisionCloudElement(
          { x: at[0], y: at[1], width: between(0, 900), height: between(0, 600) },
          opts,
        ) as AnnotationElement & { points: [number, number][] };
        // Some were stretched.
        const factor = random() < 0.5 ? 1 : between(0.3, 3);
        scene.push({
          ...cloud,
          width: cloud.width * factor,
          points: cloud.points.map(([x = 0, y = 0]) => [x * factor, y] as [number, number]),
        });
      } else {
        // Balloons, some of them copies of another, some typed over.
        const made = balloonElements(at, nextBalloonNumber(scene), opts) ?? [];
        scene.push(...made);
        const [circle, label] = made;
        if (circle && label && random() < 0.3) {
          scene.push(
            {
              ...circle,
              id: `${circle.id}c`,
              boundElements: [{ type: "text", id: `${label.id}c` }],
            } as SceneElement,
            { ...label, id: `${label.id}c`, containerId: `${circle.id}c` } as SceneElement,
          );
        }
        if (label && random() < 0.2) {
          const typed = scene.findIndex((element) => element.id === label.id);
          scene[typed] = { ...label, text: "X1", originalText: "X1" } as SceneElement;
        }
      }
    }
    return scene;
  }

  it("is idempotent with all four kinds present", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const scene = randomScene(seed);
      const context = { measure: fakeMeasure };
      const once = reconcile(scene, context);
      const twice = reconcile(once.elements, context);
      expect(twice.changed, `scene ${seed}`).toBe(false);
      expect(twice.elements, `scene ${seed}`).toBe(once.elements);
      expect(once.elements.length, `scene ${seed}`).toBe(scene.length);
      // Afterwards no two balloons that follow their number share one.
      const automatic = findBalloons(once.elements).filter(
        (balloon) => balloon.tag.role !== "manual",
      );
      const taken = automatic.map((balloon) => balloon.tag.n);
      expect(new Set(taken).size, `scene ${seed}`).toBe(taken.length);
    }
  });
});
