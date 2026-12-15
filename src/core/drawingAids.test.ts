import { describe, expect, it } from "vitest";
import type { SnapSource } from "./drawingAids";
import { keyPoints, keyPointsOf, lockToAxis, nearestKeyPoint, shapePoint } from "./drawingAids";

const box = (fields: Partial<SnapSource> & { readonly type: string }): SnapSource => ({
  id: fields.type,
  x: 100,
  y: 200,
  width: 40,
  height: 20,
  ...fields,
});

describe("lockToAxis (Shift, D-111)", () => {
  it("keeps a nearly level segment horizontal, at the pointer's x", () => {
    expect(lockToAxis([0, 0], [200, 30])).toEqual([200, 0]);
    expect(lockToAxis([10, 10], [-90, 12])).toEqual([-90, 10]);
  });

  it("keeps a nearly upright segment vertical, at the pointer's y", () => {
    expect(lockToAxis([0, 0], [30, 200])).toEqual([0, 200]);
    expect(lockToAxis([0, 0], [-5, -80])).toEqual([0, -80]);
  });

  it("goes horizontal on an exact diagonal", () => {
    expect(lockToAxis([0, 0], [50, 50])).toEqual([50, 0]);
  });
});

describe("keyPointsOf (Snap, D-110)", () => {
  it("gives a box its corners, the middles of its sides and its centre", () => {
    expect(keyPointsOf(box({ type: "rectangle" }))).toEqual([
      [100, 200],
      [140, 200],
      [140, 220],
      [100, 220],
      [120, 200],
      [140, 210],
      [120, 220],
      [100, 210],
      [120, 210],
    ]);
  });

  it("gives an ellipse and a diamond their four extreme points and centre", () => {
    const expected = [
      [120, 200],
      [140, 210],
      [120, 220],
      [100, 210],
      [120, 210],
    ];
    expect(keyPointsOf(box({ type: "ellipse" }))).toEqual(expected);
    expect(keyPointsOf(box({ type: "diamond" }))).toEqual(expected);
  });

  it("gives a line or an arrow its two ends, not its bends", () => {
    const points = [
      [0, 0],
      [30, 5],
      [60, -10],
    ];
    expect(keyPointsOf(box({ type: "line", points }))).toEqual([
      [100, 200],
      [160, 190],
    ]);
    expect(keyPointsOf(box({ type: "arrow", points }))).toEqual([
      [100, 200],
      [160, 190],
    ]);
  });

  it("turns the points of a rotated box with it", () => {
    const points = keyPointsOf(box({ type: "rectangle", angle: Math.PI / 2 }));
    // A quarter turn about the centre (120, 210): the top-left corner goes to the top right.
    expect(points[0]?.[0]).toBeCloseTo(130, 6);
    expect(points[0]?.[1]).toBeCloseTo(190, 6);
    expect(points[8]).toEqual([120, 210]);
  });

  it("gives none to text inside a shape, to freehand and to deleted elements", () => {
    expect(keyPointsOf(box({ type: "text", containerId: "r" }))).toEqual([]);
    expect(keyPointsOf(box({ type: "freedraw", points: [[0, 0]] }))).toEqual([]);
    expect(keyPointsOf(box({ type: "rectangle", isDeleted: true }))).toEqual([]);
  });

  it("leaves out the elements asked for, and points outside the area", () => {
    const elements = [box({ type: "rectangle", id: "a" }), box({ type: "ellipse", id: "b" })];
    expect(keyPoints(elements, new Set(["a"]))).toHaveLength(5);
    const area = { x: 90, y: 190, width: 35, height: 15 };
    expect(keyPoints(elements, new Set(), area)).toEqual([
      [100, 200],
      [120, 200],
      [120, 200],
    ]);
  });
});

describe("nearestKeyPoint", () => {
  it("finds the nearest point within the radius, or none", () => {
    const points = [
      [0, 0],
      [10, 0],
      [20, 0],
    ] as const;
    expect(nearestKeyPoint(points, [12, 3], 8)).toEqual([10, 0]);
    expect(nearestKeyPoint(points, [50, 50], 8)).toBeUndefined();
  });
});

describe("shapePoint", () => {
  const snap = {
    points: [
      [100, 0],
      [300, 40],
    ] as const,
    radius: 10,
  };

  it("leaves the pointer alone with no aid", () => {
    expect(shapePoint([7, 9], { lockAxis: false })).toEqual({ point: [7, 9] });
  });

  it("with Shift, locks to the axis from the origin", () => {
    expect(shapePoint([200, 30], { origin: [0, 0], lockAxis: true })).toEqual({
      point: [200, 0],
    });
  });

  it("with Snap, catches on a key point near the pointer and says which", () => {
    expect(shapePoint([104, 6], { lockAxis: false, snap })).toEqual({
      point: [100, 0],
      caught: [100, 0],
    });
    expect(shapePoint([150, 50], { lockAxis: false, snap })).toEqual({ point: [150, 50] });
  });

  it("with both, stays on the axis and lines up with a key point near its end", () => {
    // Horizontal from (0, 40): the end lines up with the key point at x = 300.
    expect(shapePoint([296, 47], { origin: [0, 40], lockAxis: true, snap })).toEqual({
      point: [300, 40],
      caught: [300, 40],
    });
    // Vertical from (100, 200): the end takes the y of the key point at (100, 0).
    expect(shapePoint([104, 5], { origin: [100, 200], lockAxis: true, snap })).toEqual({
      point: [100, 0],
      caught: [100, 0],
    });
  });

  it("without an origin, Shift does nothing and Snap still acts", () => {
    expect(shapePoint([104, 6], { lockAxis: true, snap })).toEqual({
      point: [100, 0],
      caught: [100, 0],
    });
  });
});
