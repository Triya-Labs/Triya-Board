import {
  MIN_PRINTED_TEXT_PT,
  SHEET_EDGE_TOLERANCE,
  SHEET_FIT_MARGIN_MM,
  SHEET_PLACEMENT_GAP,
} from "./limits";
import type { MetaCarrier, SheetMeta, SheetOrientation, SheetSize } from "./triyaMeta";
import { readSheetMeta, SHEET_ORIENTATIONS, SHEET_SIZES } from "./triyaMeta";

/**
 * Sheet geometry (ARCHITECTURE §6.2): paper sizes, the mapping between paper and the canvas,
 * and what is on a sheet. Everything here is a pure function over element bounds.
 *
 * One scene unit is 1/96 inch on paper at sheet scale 1. A sheet's frame may be larger than its
 * paper by a factor k ≥ 1, the sheet scale; the PDF shrinks the frame onto the paper.
 */

const MM_PER_INCH = 25.4;
export const SCENE_UNITS_PER_INCH = 96;
export const POINTS_PER_INCH = 72;

/** Width and height of each paper size in portrait, in millimetres. */
const PORTRAIT_MM: Readonly<Record<SheetSize, readonly [number, number]>> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  Letter: [215.9, 279.4],
  Tabloid: [279.4, 431.8],
};

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}

export type Point = readonly [number, number];

/** The fields of an Excalidraw element that the sheet functions read. */
export interface SceneElement extends MetaCarrier {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Rotation about the centre, in radians. */
  readonly angle?: number;
  readonly isDeleted?: boolean;
  readonly frameId?: string | null;
  readonly groupIds?: readonly string[];
  /** The name of a frame. */
  readonly name?: string | null;
  /** The points of a line, arrow or freehand stroke, relative to `x` and `y`. */
  readonly points?: readonly (readonly number[])[];
  /** The font size of a text element, in scene units. */
  readonly fontSize?: number;
  /** Whether the element is locked against selecting and editing. */
  readonly locked?: boolean;
}

function paperSizeIn(size: SheetSize, orientation: SheetOrientation, unitsPerMm: number): Size {
  const [short, long] = PORTRAIT_MM[size];
  const [width, height] = orientation === "portrait" ? [short, long] : [long, short];
  return { width: width * unitsPerMm, height: height * unitsPerMm };
}

/** Millimetres on paper as scene units at sheet scale 1. */
export function mmToUnits(mm: number): number {
  return (mm * SCENE_UNITS_PER_INCH) / MM_PER_INCH;
}

/** Points on paper as scene units at sheet scale 1. */
export function ptToUnits(points: number): number {
  return (points * SCENE_UNITS_PER_INCH) / POINTS_PER_INCH;
}

/** The paper in scene units, which is its size on the canvas at sheet scale 1. */
export function paperSize(size: SheetSize, orientation: SheetOrientation): Size {
  return paperSizeIn(size, orientation, SCENE_UNITS_PER_INCH / MM_PER_INCH);
}

/** The paper in PDF points (1/72 inch). */
export function paperSizePt(size: SheetSize, orientation: SheetOrientation): Size {
  return paperSizeIn(size, orientation, POINTS_PER_INCH / MM_PER_INCH);
}

/** The paper of a sheet in PDF points. A sheet made from a PDF page carries its own size. */
export function sheetPaperPt(meta: SheetMeta): Size {
  if (meta.paper) return { width: meta.paper.widthPt, height: meta.paper.heightPt };
  return paperSizePt(meta.size, meta.orientation);
}

/** The paper of a sheet in scene units. */
export function sheetPaper(meta: SheetMeta): Size {
  const points = sheetPaperPt(meta);
  const unitsPerPoint = SCENE_UNITS_PER_INCH / POINTS_PER_INCH;
  return { width: points.width * unitsPerPoint, height: points.height * unitsPerPoint };
}

/** The sheet scale k of a frame this wide: how many times larger than its paper it is drawn. */
export function sheetScale(frameWidth: number, meta: SheetMeta): number {
  return Math.max(1, frameWidth / sheetPaper(meta).width);
}

/** The size, in points, at which text of this font size prints on a sheet of scale k. */
export function printedPointSize(fontSize: number, scale: number): number {
  return (fontSize * POINTS_PER_INCH) / SCENE_UNITS_PER_INCH / scale;
}

/** Paper sizes closer than this, in points, are the same paper. */
export const SAME_PAPER_PT = 1;

/** What a sheet's label is made from. */
type LabelledPaper = Pick<SheetMeta, "size" | "orientation"> & Partial<Pick<SheetMeta, "paper">>;

/**
 * "A3 landscape". A sheet made from a PDF page whose size has no name says its size instead:
 * "500 × 300 mm" (IN-3).
 */
export function sheetLabel(meta: LabelledPaper): string {
  if (meta.paper) {
    const named = paperSizePt(meta.size, meta.orientation);
    const { widthPt, heightPt } = meta.paper;
    if (
      Math.abs(named.width - widthPt) > SAME_PAPER_PT ||
      Math.abs(named.height - heightPt) > SAME_PAPER_PT
    ) {
      const mm = (points: number) => Math.round((points * MM_PER_INCH) / POINTS_PER_INCH);
      return `${mm(widthPt)} × ${mm(heightPt)} mm`;
    }
  }
  return `${meta.size} ${meta.orientation}`;
}

/** The name a sheet's frame carries: "Sheet 2 — A3 landscape". */
export function sheetName(number: number, meta: LabelledPaper): string {
  return `Sheet ${number} — ${sheetLabel(meta)}`;
}

// ---------------------------------------------------------------------------------------------
// Element bounds
// ---------------------------------------------------------------------------------------------

/** The element's box before rotation. Lines and strokes are measured over their points. */
function unrotatedBox(element: SceneElement): Rect {
  const points = element.points;
  if (points && points.length > 0) {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const point of points) {
      const px = point[0] ?? 0;
      const py = point[1] ?? 0;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    return { x: element.x + minX, y: element.y + minY, width: maxX - minX, height: maxY - minY };
  }
  // A shape that is being drawn leftwards or upwards has a negative size for a moment.
  return {
    x: Math.min(element.x, element.x + element.width),
    y: Math.min(element.y, element.y + element.height),
    width: Math.abs(element.width),
    height: Math.abs(element.height),
  };
}

export type Quad = readonly [Point, Point, Point, Point];

/**
 * The four corners of the element's box, rotated as the element is. `pad` widens the box on
 * every side first, to take in the thickness of a stroke.
 */
export function elementQuad(element: SceneElement, pad = 0): Quad {
  const box = grow(unrotatedBox(element), pad);
  const corners: [Point, Point, Point, Point] = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x + box.width, box.y + box.height],
    [box.x, box.y + box.height],
  ];
  const angle = element.angle ?? 0;
  if (angle === 0) return corners;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const turn = ([px, py]: Point): Point => [
    cx + (px - cx) * cos - (py - cy) * sin,
    cy + (px - cx) * sin + (py - cy) * cos,
  ];
  return [turn(corners[0]), turn(corners[1]), turn(corners[2]), turn(corners[3])];
}

/** The upright rectangle around some points. */
function boundsOfPoints(points: readonly Point[]): Rect {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const [px, py] of points) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** The upright rectangle around the elements, or undefined when there are none. */
export function boundsOfElements(elements: readonly SceneElement[]): Rect | undefined {
  if (elements.length === 0) return undefined;
  return boundsOfPoints(elements.flatMap((element) => [...elementQuad(element)]));
}

export function rectOf(element: SceneElement): Rect {
  return { x: element.x, y: element.y, width: element.width, height: element.height };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function grow(rect: Rect, by: number): Rect {
  return {
    x: rect.x - by,
    y: rect.y - by,
    width: rect.width + 2 * by,
    height: rect.height + 2 * by,
  };
}

/** The interval a set of points covers along an axis. */
function project(points: readonly Point[], [ax, ay]: Point): readonly [number, number] {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const [px, py] of points) {
    const value = px * ax + py * ay;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return [min, max];
}

/**
 * Whether a convex quadrilateral and an upright rectangle share any area (separating axis
 * test). Touching edges do not count. A quad without area, such as a straight line, counts when
 * it runs through the rectangle.
 */
function quadIntersectsRect(quad: readonly Point[], rect: Rect): boolean {
  if (rect.width <= 0 || rect.height <= 0) return false;
  const corners: readonly Point[] = [
    [rect.x, rect.y],
    [rect.x + rect.width, rect.y],
    [rect.x + rect.width, rect.y + rect.height],
    [rect.x, rect.y + rect.height],
  ];
  const axes: Point[] = [
    [1, 0],
    [0, 1],
  ];
  for (let index = 0; index < 2; index += 1) {
    const from = quad[index];
    const to = quad[index + 1];
    if (!from || !to) continue;
    const edge: Point = [to[0] - from[0], to[1] - from[1]];
    // An edge without length gives no direction to test.
    if (edge[0] !== 0 || edge[1] !== 0) axes.push([-edge[1], edge[0]]);
  }
  for (const axis of axes) {
    const [quadMin, quadMax] = project(quad, axis);
    const [rectMin, rectMax] = project(corners, axis);
    if (!(quadMin < rectMax && rectMin < quadMax)) return false;
  }
  return true;
}

function quadInsideRect(quad: readonly Point[], rect: Rect): boolean {
  return quad.every(
    ([px, py]) =>
      px >= rect.x && px <= rect.x + rect.width && py >= rect.y && py <= rect.y + rect.height,
  );
}

/** Where an element is in relation to a sheet (SHT-3, SHT-6). */
export type SheetRelation = "inside" | "crossing" | "outside";

/**
 * Classifies an element against a sheet's rectangle by its bounds alone. `frameId` is not
 * consulted: what prints is what lies on the paper (ARCHITECTURE §6.2).
 */
export function relationToSheet(
  element: SceneElement,
  sheet: Rect,
  tolerance: number = SHEET_EDGE_TOLERANCE,
): SheetRelation {
  const quad = elementQuad(element);
  if (quadInsideRect(quad, grow(sheet, tolerance))) return "inside";
  return quadIntersectsRect(quad, grow(sheet, -tolerance)) ? "crossing" : "outside";
}

// ---------------------------------------------------------------------------------------------
// Sheets on a scene
// ---------------------------------------------------------------------------------------------

/** A sheet element with its metadata, as found on a scene. */
export interface FoundSheet<T extends SceneElement = SceneElement> {
  readonly element: T;
  readonly meta: SheetMeta;
  /** The sheet's place in the sheet list, from 1: the X of "Sheet X of Y". */
  readonly number: number;
}

/**
 * The sheets on a scene, in sheet-list order: by `order`, and for sheets that share one (a
 * duplicated sheet) by their place in the drawing.
 */
export function findSheets<T extends SceneElement>(elements: readonly T[]): FoundSheet<T>[] {
  const found: { element: T; meta: SheetMeta; index: number }[] = [];
  elements.forEach((element, index) => {
    if (element.isDeleted === true) return;
    const meta = readSheetMeta(element);
    if (meta) found.push({ element, meta, index });
  });
  found.sort((a, b) => a.meta.order - b.meta.order || a.index - b.index);
  return found.map(({ element, meta }, position) => ({ element, meta, number: position + 1 }));
}

/** Frames are places for content, not content: they never print and never cross. */
export function isContent(element: SceneElement): boolean {
  return element.isDeleted !== true && element.type !== "frame" && element.type !== "magicframe";
}

/** What later phases need to know about one sheet (title strip, issue preview, PDF). */
export interface SheetInfo {
  readonly id: string;
  /** The sheet's place in the sheet list, from 1: the X of "Sheet X of Y". */
  readonly number: number;
  /** The raw `order` value the place is derived from. */
  readonly order: number;
  readonly size: SheetSize;
  readonly orientation: SheetOrientation;
  /** "A3 landscape" */
  readonly label: string;
  /** The name the frame should carry: "Sheet 2 — A3 landscape". */
  readonly name: string;
  /** The paper in PDF points. */
  readonly paper: Size;
  /** The sheet scale k ≥ 1: the frame is this many times larger than the paper. */
  readonly scale: number;
  /** The frame on the canvas, in scene units. */
  readonly rect: Rect;
  /** Every element that prints on this sheet, in drawing order: inside it or crossing its edge. */
  readonly printingIds: readonly string[];
  /** The printing elements that cross the sheet's edge and are clipped there (SHT-6). */
  readonly crossingIds: readonly string[];
  /** Made from a PDF page (IN-3): it has the page's size and a stamp instead of a strip. */
  readonly fromPdf: boolean;
}

/** The sheets of a scene in sheet-list order, with what prints on each. Y is the list's length. */
export function listSheets(elements: readonly SceneElement[]): SheetInfo[] {
  const content = elements.filter(isContent);
  return findSheets(elements).map(({ element, meta, number }) => {
    const rect = rectOf(element);
    const printingIds: string[] = [];
    const crossingIds: string[] = [];
    for (const candidate of content) {
      const relation = relationToSheet(candidate, rect);
      if (relation === "outside") continue;
      printingIds.push(candidate.id);
      if (relation === "crossing") crossingIds.push(candidate.id);
    }
    return {
      id: element.id,
      number,
      order: meta.order,
      size: meta.size,
      orientation: meta.orientation,
      label: sheetLabel(meta),
      name: sheetName(number, meta),
      paper: sheetPaperPt(meta),
      scale: sheetScale(element.width, meta),
      rect,
      printingIds,
      crossingIds,
      fromPdf: meta.source === "pdf",
    };
  });
}

/**
 * The elements a new sheet takes in as its frame's children, so that they move with it: those
 * wholly inside the rectangle that belong to no frame yet. A group goes in whole or not at all.
 * This is what Excalidraw does when a frame is drawn around shapes. It is a convenience for
 * moving things; what prints is still decided by geometry alone.
 */
export function elementsToAdopt(elements: readonly SceneElement[], sheet: Rect): string[] {
  const inside = new Set<string>();
  const brokenGroups = new Set<string>();
  const outermostGroup = (element: SceneElement) => element.groupIds?.at(-1);
  for (const element of elements) {
    if (!isContent(element)) continue;
    const free = element.frameId === null || element.frameId === undefined;
    if (free && relationToSheet(element, sheet) === "inside") {
      inside.add(element.id);
    } else {
      const group = outermostGroup(element);
      if (group !== undefined) brokenGroups.add(group);
    }
  }
  return elements
    .filter((element) => {
      if (!inside.has(element.id)) return false;
      const group = outermostGroup(element);
      return group === undefined || !brokenGroups.has(group);
    })
    .map((element) => element.id);
}

// ---------------------------------------------------------------------------------------------
// Placing and fitting
// ---------------------------------------------------------------------------------------------

/**
 * Where a new sheet of this size goes: centred on the given point, or, if that would put it on
 * top of another sheet, moved right until it is clear of them all (SHT-1).
 */
export function placeSheetRect(
  centre: Point,
  size: Size,
  existing: readonly Rect[],
  gap: number = SHEET_PLACEMENT_GAP,
): Rect {
  let rect: Rect = {
    x: centre[0] - size.width / 2,
    y: centre[1] - size.height / 2,
    width: size.width,
    height: size.height,
  };
  // Each step moves past the sheet that is in the way, so this ends after at most one step per
  // sheet. Sorted, so that the nearest obstacle is cleared first.
  const obstacles = [...existing].sort((a, b) => a.x - b.x);
  for (let moved = true; moved; ) {
    moved = false;
    for (const other of obstacles) {
      if (rectsIntersect(rect, other)) {
        rect = { ...rect, x: other.x + other.width + gap };
        moved = true;
      }
    }
  }
  return rect;
}

/** A paper size and orientation, as chosen for a sheet. */
export interface SheetChoice {
  readonly size: SheetSize;
  readonly orientation: SheetOrientation;
}

/** The very first sheet on a device (SHT-2). */
export const DEFAULT_SHEET_CHOICE: SheetChoice = { size: "A3", orientation: "landscape" };

/** Reads a remembered choice. Anything that is not one, such as nothing at all, is undefined. */
export function parseSheetChoice(value: unknown): SheetChoice | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { size, orientation } = value as { size?: unknown; orientation?: unknown };
  const knownSize = SHEET_SIZES.find((candidate) => candidate === size);
  const knownOrientation = SHEET_ORIENTATIONS.find((candidate) => candidate === orientation);
  return knownSize && knownOrientation
    ? { size: knownSize, orientation: knownOrientation }
    : undefined;
}

/** The paper in the units it is known by: "297 × 420 mm", "8.5 × 11 in". */
export function paperDimensions(size: SheetSize, orientation: SheetOrientation): string {
  const [short, long] = PORTRAIT_MM[size];
  const [width, height] = orientation === "portrait" ? [short, long] : [long, short];
  if (paperFamily(size) === "us") {
    return `${width / MM_PER_INCH} × ${height / MM_PER_INCH} in`;
  }
  return `${width} × ${height} mm`;
}

/** What "Fit a sheet around my content" proposes (SHT-5). */
export interface FitPlan {
  readonly size: SheetSize;
  readonly orientation: SheetOrientation;
  /** The sheet scale k of the proposed sheet. */
  readonly scale: number;
  /** The proposed frame, centred on the content. */
  readonly rect: Rect;
}

/** The two families of paper sizes. Nobody mixes them on one job. */
export type PaperFamily = "iso" | "us";

export function paperFamily(size: SheetSize): PaperFamily {
  return size === "Letter" || size === "Tabloid" ? "us" : "iso";
}

/**
 * Picks the paper for some content (ARCHITECTURE §6.2): for each of the ten sizes and
 * orientations, k = max(1, content ÷ usable area). The smallest k wins, so the content prints as
 * large as it can. Among equals the preferred family wins, then the smallest paper, then the
 * orientation that matches the content.
 *
 * The family matters because Letter is a little smaller than A4, and Tabloid than A3: without
 * it, someone who works on A-sizes would be handed Letter for every small drawing.
 *
 * `bottomMm` is the paper kept free below the content when that is more than the margin: the
 * room a title strip takes (TTL-1). The content is centred in what is left above it.
 */
export function fitSheet(
  content: Rect,
  prefer: PaperFamily = "iso",
  marginMm: number = SHEET_FIT_MARGIN_MM,
  bottomMm: number = marginMm,
): FitPlan {
  const margin = mmToUnits(marginMm);
  const bottom = Math.max(margin, mmToUnits(bottomMm));
  const preferred: SheetOrientation = content.height > content.width ? "portrait" : "landscape";
  /** Lower is better, field by field. */
  type Rank = readonly [scale: number, otherFamily: number, area: number, otherOrientation: number];
  const isBetter = (a: Rank, b: Rank): boolean => {
    for (let index = 0; index < a.length; index += 1) {
      const difference = (a[index] ?? 0) - (b[index] ?? 0);
      if (Math.abs(difference) > 1e-9) return difference < 0;
    }
    return false;
  };

  let best: { plan: FitPlan; rank: Rank } | undefined;
  for (const size of SHEET_SIZES) {
    for (const orientation of SHEET_ORIENTATIONS) {
      const paper = paperSize(size, orientation);
      const scale = Math.max(
        1,
        content.width / (paper.width - 2 * margin),
        content.height / (paper.height - margin - bottom),
      );
      const rank: Rank = [
        scale,
        paperFamily(size) === prefer ? 0 : 1,
        paper.width * paper.height,
        orientation === preferred ? 0 : 1,
      ];
      if (best && !isBetter(rank, best.rank)) continue;
      const width = paper.width * scale;
      const height = paper.height * scale;
      // The middle of the room for content: lower margins differ, so it is above the paper's.
      const roomMiddle = ((margin + paper.height - bottom) / 2) * scale;
      best = {
        rank,
        plan: {
          size,
          orientation,
          scale,
          rect: {
            x: content.x + content.width / 2 - width / 2,
            y: content.y + content.height / 2 - roomMiddle,
            width,
            height,
          },
        },
      };
    }
  }
  if (!best) throw new Error("There is no paper size to fit to");
  return best.plan;
}

/**
 * What "Fit a sheet around my content" fits around: the selection if there is one, otherwise
 * everything that is not on a sheet yet (SHT-5). Sheets themselves are never content.
 */
export function elementsToFit<T extends SceneElement>(
  elements: readonly T[],
  selectedIds: readonly string[],
): { readonly elements: T[]; readonly from: "selection" | "unsheeted" } {
  const selected = new Set(selectedIds);
  const chosen = elements.filter((element) => selected.has(element.id) && isContent(element));
  if (chosen.length > 0) return { elements: chosen, from: "selection" };
  const sheets = findSheets(elements).map((sheet) => rectOf(sheet.element));
  return {
    from: "unsheeted",
    elements: elements.filter(
      (element) =>
        isContent(element) &&
        sheets.every((sheet) => relationToSheet(element, sheet) === "outside"),
    ),
  };
}

/**
 * The point size at which the smallest text among the elements prints on a sheet of scale k, or
 * null when there is no text.
 */
export function smallestPrintedTextPt(
  elements: readonly SceneElement[],
  scale: number,
): number | null {
  let smallest: number | null = null;
  for (const element of elements) {
    if (element.type !== "text" || element.isDeleted === true) continue;
    const fontSize = element.fontSize;
    if (typeof fontSize !== "number" || !(fontSize > 0)) continue;
    const printed = printedPointSize(fontSize, scale);
    if (smallest === null || printed < smallest) smallest = printed;
  }
  return smallest;
}

/** Whether text of this printed size raises the small-text warning (SHT-5). */
export function isTextTooSmall(printedPt: number | null): boolean {
  return printedPt !== null && printedPt < MIN_PRINTED_TEXT_PT;
}
