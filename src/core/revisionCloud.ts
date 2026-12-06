/**
 * The geometry of a revision cloud (ANN-1): a scalloped outline whose scallops keep their size
 * whatever the size of the cloud. Pure, and free of the app's import aliases, so the PDF
 * fidelity corpus (tests/golden/scenes.ts) draws its clouds with the same points.
 */
import type { Point, Rect } from "./sheets";

// Only types are imported here, so that Node can run this file as it is: the sizes come in as
// arguments, and the smart layer passes the ones in limits.ts.

/** A revision cloud's shape: a closed line, as Excalidraw keeps one. */
export interface CloudShape {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Relative to x and y. The first is [0, 0], and the last is the first again. */
  readonly points: readonly (readonly [number, number])[];
}

/** Points drawn along each scallop, besides the one it starts at. Even, so one is the crest. */
const POINTS_PER_SCALLOP = 8;

/**
 * The scalloped outline around a rectangle. Each edge gets a whole number of scallops about
 * `scallop` long, so their size does not depend on the size of the cloud. Every scallop is an
 * arc that bulges outwards by the same amount, never more than half its length, so the outline
 * reaches exactly that far beyond the rectangle on every side. A rectangle smaller than one
 * scallop is taken as one scallop wide or high.
 *
 * The same rectangle always gives the same points.
 */
export function cloudOutline(inner: Rect, scallop: number, bulge: number): CloudShape {
  const width = Math.max(scallop, inner.width);
  const height = Math.max(scallop, inner.height);
  const points: [number, number][] = [[0, 0]];
  // Clockwise from the top-left corner. The outward side of each edge is to its left.
  const corners: Point[] = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ];
  corners.forEach((start, index) => {
    const end = corners[(index + 1) % 4] as Point;
    const edgeX = end[0] - start[0];
    const edgeY = end[1] - start[1];
    const edgeLength = Math.hypot(edgeX, edgeY);
    const count = Math.max(1, Math.round(edgeLength / scallop));
    const chord = edgeLength / count;
    const ux = edgeX / edgeLength;
    const uy = edgeY / edgeLength;
    // Outward: the edge's direction turned a quarter to the left (y grows downwards).
    const nx = uy;
    const ny = -ux;
    const radius = (chord * chord) / 4 / (2 * bulge) + bulge / 2;
    const halfAngle = Math.asin(Math.min(1, chord / 2 / radius));
    for (let arc = 0; arc < count; arc += 1) {
      const ax = start[0] + ux * chord * arc;
      const ay = start[1] + uy * chord * arc;
      const mx = ax + (ux * chord) / 2;
      const my = ay + (uy * chord) / 2;
      const cx = mx - nx * (radius - bulge);
      const cy = my - ny * (radius - bulge);
      for (let step = 1; step <= POINTS_PER_SCALLOP; step += 1) {
        if (step === POINTS_PER_SCALLOP) {
          // The end of the arc exactly, so the outline does not drift.
          const last = arc === count - 1;
          points.push(last ? [end[0], end[1]] : [ax + ux * chord, ay + uy * chord]);
          continue;
        }
        const angle = -halfAngle + (2 * halfAngle * step) / POINTS_PER_SCALLOP;
        points.push([
          cx + radius * (Math.cos(angle) * nx + Math.sin(angle) * ux),
          cy + radius * (Math.cos(angle) * ny + Math.sin(angle) * uy),
        ]);
      }
    }
  });
  // Closed: the last point is the first.
  points[points.length - 1] = [0, 0];
  let minX = 0;
  let minY = 0;
  let maxX = 0;
  let maxY = 0;
  for (const [px, py] of points) {
    minX = Math.min(minX, px);
    minY = Math.min(minY, py);
    maxX = Math.max(maxX, px);
    maxY = Math.max(maxY, py);
  }
  return { x: inner.x, y: inner.y, width: maxX - minX, height: maxY - minY, points };
}
