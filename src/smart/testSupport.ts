import type { SceneElement } from "@/core/sheets";
import { paperSize } from "@/core/sheets";
import type { SheetMeta, SheetOrientation, SheetSize } from "@/core/triyaMeta";

/** Builders for the smart layer's unit tests. Not part of the app. */

export const sheetMeta = (
  order: number,
  size: SheetSize = "A3",
  orientation: SheetOrientation = "landscape",
): SheetMeta => ({ v: 1, kind: "sheet", size, orientation, order });

/** A sheet frame of its paper's shape at the given scale, with whatever name it is given. */
export function sheetElement(
  id: string,
  meta: SheetMeta,
  at: { x?: number; y?: number; scale?: number; name?: string | null } = {},
): SceneElement {
  const paper = paperSize(meta.size, meta.orientation);
  const scale = at.scale ?? 1;
  return {
    id,
    type: "frame",
    x: at.x ?? 0,
    y: at.y ?? 0,
    width: paper.width * scale,
    height: paper.height * scale,
    angle: 0,
    name: at.name ?? null,
    frameId: null,
    groupIds: [],
    customData: { triya: meta },
  };
}

export function shapeElement(
  id: string,
  x: number,
  y: number,
  width = 100,
  height = 60,
  more: Partial<SceneElement> = {},
): SceneElement {
  return { id, type: "rectangle", x, y, width, height, angle: 0, frameId: null, ...more };
}

/** A small repeatable random source (mulberry32), so a failing case can be run again. */
export function randomSource(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
