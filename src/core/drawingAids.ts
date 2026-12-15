import type { Point } from "./sheets";

/**
 * The drawing aids that act on a pointer while a line is drawn (ANN-2, DECISIONS D-110, D-111):
 * Shift keeps the line truly horizontal or vertical, and Snap catches its ends on the key
 * points of the shapes around it. They serve Excalidraw's line and arrow tools (through
 * `src/excalidraw/drawingInput.ts`) and the app's own annotation tools alike. Pure: scene units
 * in, scene units out.
 */

/** The fields of an element its key points are read from. */
export interface SnapSource {
  readonly id: string;
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Rotation about the centre, in radians. */
  readonly angle?: number;
  readonly isDeleted?: boolean;
  /** Set on the text inside a shape or on an arrow: it has no points of its own. */
  readonly containerId?: string | null;
  readonly points?: readonly (readonly number[])[];
}

/**
 * The pointer moved to the end of the segment that starts at `origin`, so that the segment is
 * horizontal or vertical: whichever is nearer to where the pointer is.
 */
export function lockToAxis(origin: Point, point: Point): Point {
  const dx = Math.abs(point[0] - origin[0]);
  const dy = Math.abs(point[1] - origin[1]);
  return dx >= dy ? [point[0], origin[1]] : [origin[0], point[1]];
}

function rotate(point: Point, centre: Point, angle: number): Point {
  if (!angle) return point;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = point[0] - centre[0];
  const dy = point[1] - centre[1];
  return [centre[0] + dx * cos - dy * sin, centre[1] + dx * sin + dy * cos];
}

/**
 * The points of an element a line's end can catch on: a box's corners, the middles of its sides
 * and its centre; a diamond's and an ellipse's four extreme points and centre; the two ends of a
 * line or an arrow. Text inside a shape has none: its shape has them.
 */
export function keyPointsOf(element: SnapSource): Point[] {
  if (element.isDeleted || element.containerId) return [];
  const { x, y, width, height } = element;
  if (element.points && (element.type === "line" || element.type === "arrow")) {
    const first = element.points[0];
    const last = element.points[element.points.length - 1];
    return [first, last]
      .filter((point): point is readonly number[] => point !== undefined)
      .map((point) => [x + (point[0] ?? 0), y + (point[1] ?? 0)] as Point);
  }
  if (element.type === "freedraw") return [];
  const centre: Point = [x + width / 2, y + height / 2];
  const middles: Point[] = [
    [x + width / 2, y],
    [x + width, y + height / 2],
    [x + width / 2, y + height],
    [x, y + height / 2],
  ];
  const corners: Point[] = [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ];
  const points =
    element.type === "ellipse" || element.type === "diamond"
      ? [...middles, centre]
      : [...corners, ...middles, centre];
  return points.map((point) => rotate(point, centre, element.angle ?? 0));
}

/** The key points of every element but those left out, within `area` when one is given. */
export function keyPoints(
  elements: readonly SnapSource[],
  leaveOut: ReadonlySet<string> = new Set(),
  area?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  },
): Point[] {
  const inside = (point: Point) =>
    !area ||
    (point[0] >= area.x &&
      point[0] <= area.x + area.width &&
      point[1] >= area.y &&
      point[1] <= area.y + area.height);
  return elements.flatMap((element) =>
    leaveOut.has(element.id) ? [] : keyPointsOf(element).filter(inside),
  );
}

/** The key point nearest to `point`, if one is within `radius`. */
export function nearestKeyPoint(
  points: readonly Point[],
  point: Point,
  radius: number,
): Point | undefined {
  let best: Point | undefined;
  let bestDistance = radius;
  for (const candidate of points) {
    const distance = Math.hypot(candidate[0] - point[0], candidate[1] - point[1]);
    if (distance <= bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

export interface ShapeOptions {
  /** Where the segment being drawn starts. Without it, only Snap acts. */
  readonly origin?: Point;
  /** Whether Shift is held: the segment is kept horizontal or vertical. */
  readonly lockAxis: boolean;
  /** The key points to catch on, when Snap is on, and how near the pointer must come. */
  readonly snap?: { readonly points: readonly Point[]; readonly radius: number };
}

export interface ShapedPoint {
  /** Where the end of the segment goes. */
  readonly point: Point;
  /** The key point it caught on, to be marked on the screen. */
  readonly caught?: Point;
}

/**
 * Where a line's end goes for a pointer at `point`. With Shift the segment is kept horizontal or
 * vertical; with Snap the end catches on a key point near it. With both, the end stays on the
 * axis and lines up with a key point near it (the key point's x on a horizontal, its y on a
 * vertical).
 */
export function shapePoint(point: Point, options: ShapeOptions): ShapedPoint {
  const { origin, lockAxis, snap } = options;
  if (lockAxis && origin) {
    const locked = lockToAxis(origin, point);
    if (!snap) return { point: locked };
    const caught = nearestKeyPoint(snap.points, locked, snap.radius);
    if (!caught) return { point: locked };
    const horizontal = locked[1] === origin[1];
    const aligned: Point = horizontal ? [caught[0], origin[1]] : [origin[0], caught[1]];
    return { point: aligned, caught };
  }
  if (snap) {
    const caught = nearestKeyPoint(snap.points, point, snap.radius);
    if (caught) return { point: caught, caught };
  }
  return { point };
}
