import type { SceneElement } from "@/core/sheets";
import { paperSize } from "@/core/sheets";
import type { SheetMeta, SheetOrientation, SheetSize } from "@/core/triyaMeta";
import type { StripContext } from "./reconcile";
import type { MeasureText, StripFields } from "./titleStrip";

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

/** The line height the fake font has. */
export const FAKE_LINE_HEIGHT = 1.35;

/**
 * A font for tests in which every character is half as wide as the font is high. Text measured
 * with it is as wide as its longest line.
 */
export const fakeMeasure: MeasureText = (text, fontSize) => {
  const lines = text.split("\n");
  const longest = Math.max(...lines.map((line) => Array.from(line).length));
  return {
    width: longest * fontSize * 0.5,
    height: lines.length * fontSize * FAKE_LINE_HEIGHT,
    lineHeight: FAKE_LINE_HEIGHT,
  };
};

/** What a strip says on a board in a project, with every field filled in. */
export const stripFields = (changes: Partial<StripFields> = {}): StripFields => ({
  project: "Pump Station",
  title: "Strainer arrangement",
  number: "SK-001",
  revision: "–",
  date: "2026-12-05",
  author: "S. Patil",
  ...changes,
});

/** What the reconciler is told about a board, for the strip rule. */
export const stripContext = (changes: Partial<StripContext> = {}): StripContext => ({
  variant: "minimal",
  fields: stripFields(),
  revisions: [],
  measure: fakeMeasure,
  ...changes,
});
