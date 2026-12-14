import {
  ANNOTATION_TEXT_SIZE,
  BALLOON_DIAMETER_UNITS,
  LEADER_TEXT_GAP_UNITS,
  REVCLOUD_BULGE_SHARE,
  REVCLOUD_SCALLOP_UNITS,
  REVCLOUD_TOLERANCE_UNITS,
} from "@/core/limits";
import type { CloudShape } from "@/core/revisionCloud";
import { cloudOutline } from "@/core/revisionCloud";
import type { Point, Rect, SceneElement } from "@/core/sheets";
import { findSheets } from "@/core/sheets";
import { FONT_FAMILY_CLEAN, ROUGHNESS_CLEAN } from "@/core/style";
import type { AnnotationMeta } from "@/core/triyaMeta";
import { readTriyaMeta } from "@/core/triyaMeta";
import type { MeasureText } from "./titleStrip";

/**
 * The annotation tools (ANN-1, ARCHITECTURE §6.5) as pure functions: each takes where the user
 * pressed and let go, and gives the ordinary Excalidraw elements that make up the annotation.
 * Nothing is measured: a dimension says what the user types (PRD principle 5).
 *
 *  - Dimension line: an arrow with arrowheads at both ends and a text label bound to it.
 *  - Leader: an arrow with its head at the target, grouped with a note at its tail.
 *  - Revision cloud: one closed line whose edges are scallops of a fixed size.
 *  - Numbered balloon: a circle with its number as bound text.
 *
 * Every element is in the clean style whatever the board is drawn in, in the board's current
 * stroke colour, and carries `customData.triya` with `kind` set to what it is part of. In plain
 * Excalidraw they are an arrow, a text, a line and an ellipse (ANN-3).
 */

/** A generated element: the fields the smart layer reads, and Excalidraw's own besides. */
export interface AnnotationElement extends SceneElement {
  readonly [key: string]: unknown;
}

export type AnnotationKind = AnnotationMeta["kind"];

/** What an annotation is drawn with. */
export interface AnnotationStyle {
  /** The board's current stroke colour. */
  readonly strokeColor: string;
}

export interface AnnotationOptions {
  readonly style: AnnotationStyle;
  readonly measure: MeasureText;
  /** A new, unique element id each time it is called. */
  readonly newId: () => string;
  /** The sheet the annotation lies on, or null. Its parts all belong to the same frame. */
  readonly frameId?: string | null;
}

/** An element as the smart layer sees it: Excalidraw's fields are read by name. */
type Loose = SceneElement & { readonly [key: string]: unknown };

const loose = (element: SceneElement): Loose => element as Loose;

/** The annotation metadata of an element, or undefined when it carries none. */
export function readAnnotationMeta(element: SceneElement): AnnotationMeta | undefined {
  const meta = readTriyaMeta(element);
  if (
    meta?.kind === "dimension" ||
    meta?.kind === "leader" ||
    meta?.kind === "revcloud" ||
    meta?.kind === "balloon"
  ) {
    return meta;
  }
  return undefined;
}

function meta(kind: AnnotationKind, more: Omit<AnnotationMeta, "v" | "kind"> = {}): AnnotationMeta {
  return { v: 1, kind, ...more };
}

/** What every part carries. Only fields Excalidraw keeps exactly as given are set. */
function base(
  type: string,
  id: string,
  options: AnnotationOptions,
  tag: AnnotationMeta,
): AnnotationElement {
  return {
    id,
    type,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    angle: 0,
    frameId: options.frameId ?? null,
    groupIds: [],
    locked: false,
    strokeColor: options.style.strokeColor,
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    // The clean style, whatever the board is drawn in: annotations are read, not admired.
    roughness: ROUGHNESS_CLEAN,
    opacity: 100,
    roundness: null,
    customData: { triya: tag },
  };
}

/** The height of one line of annotation text, from the clean font. Undefined: not measurable yet. */
function emptyTextSize(measure: MeasureText): { height: number; lineHeight: number } | undefined {
  const size = measure("0", ANNOTATION_TEXT_SIZE);
  return size && { height: size.height, lineHeight: size.lineHeight };
}

/** A text element in the clean font at the annotation size. */
function textElement(
  id: string,
  options: AnnotationOptions,
  tag: AnnotationMeta,
  text: string,
  size: { width: number; height: number; lineHeight: number },
  more: Record<string, unknown>,
): AnnotationElement {
  return {
    ...base("text", id, options, tag),
    width: size.width,
    height: size.height,
    text,
    originalText: text,
    fontSize: ANNOTATION_TEXT_SIZE,
    fontFamily: FONT_FAMILY_CLEAN,
    textAlign: "center",
    verticalAlign: "middle",
    containerId: null,
    lineHeight: size.lineHeight,
    autoResize: true,
    ...more,
  };
}

/** A straight arrow from one point to another. */
function arrowElement(
  id: string,
  options: AnnotationOptions,
  tag: AnnotationMeta,
  from: Point,
  to: Point,
  heads: { start: string | null; end: string | null },
): AnnotationElement {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return {
    ...base("arrow", id, options, tag),
    x: from[0],
    y: from[1],
    width: Math.abs(dx),
    height: Math.abs(dy),
    points: [
      [0, 0],
      [dx, dy],
    ],
    startArrowhead: heads.start,
    endArrowhead: heads.end,
    startBinding: null,
    endBinding: null,
    lastCommittedPoint: null,
    elbowed: false,
  };
}

// ── Dimension line ──────────────────────────────────────────────────────────────────────────

/**
 * A dimension line from `from` to `to`: an arrow with an arrowhead at each end and an empty label
 * bound to it, which the tool opens for typing at once. Undefined while the clean font cannot be
 * measured yet.
 */
export function dimensionElements(
  from: Point,
  to: Point,
  options: AnnotationOptions,
): AnnotationElement[] | undefined {
  const size = emptyTextSize(options.measure);
  if (!size) return undefined;
  const arrowId = options.newId();
  const labelId = options.newId();
  const arrow = {
    ...arrowElement(arrowId, options, meta("dimension", { role: "line" }), from, to, {
      start: "arrow",
      end: "arrow",
    }),
    boundElements: [{ type: "text", id: labelId }],
  };
  // Excalidraw puts an arrow's label on the middle of the arrow.
  const label = textElement(
    labelId,
    options,
    meta("dimension", { role: "label" }),
    "",
    {
      width: 0,
      ...size,
    },
    {
      x: (from[0] + to[0]) / 2,
      y: (from[1] + to[1]) / 2 - size.height / 2,
      containerId: arrowId,
    },
  );
  return [arrow, label];
}

// ── Leader ──────────────────────────────────────────────────────────────────────────────────

/** Where a leader's note goes: beside the tail, on the side away from the target. */
export function leaderNotePlace(
  arrow: SceneElement,
  note: { readonly width: number; readonly height: number },
): { x: number; y: number; textAlign: "left" | "right" } | undefined {
  const points = arrow.points;
  const last = points?.[points.length - 1];
  if (!last || last.length < 2) return undefined;
  const tailX = arrow.x + (last[0] ?? 0);
  const tailY = arrow.y + (last[1] ?? 0);
  const toTheRight = (last[0] ?? 0) >= (points?.[0]?.[0] ?? 0);
  return {
    x: toTheRight ? tailX + LEADER_TEXT_GAP_UNITS : tailX - LEADER_TEXT_GAP_UNITS - note.width,
    y: tailY - note.height / 2,
    textAlign: toTheRight ? "left" : "right",
  };
}

/**
 * A leader from `target` to `tail`: an arrow with its head at the target, and an empty note at
 * the tail, grouped together. The tool opens the note for typing at once. Undefined while the
 * clean font cannot be measured yet.
 */
export function leaderElements(
  target: Point,
  tail: Point,
  options: AnnotationOptions,
): AnnotationElement[] | undefined {
  const size = emptyTextSize(options.measure);
  if (!size) return undefined;
  const groupId = options.newId();
  const arrow = {
    ...arrowElement(options.newId(), options, meta("leader", { role: "arrow" }), target, tail, {
      start: "arrow",
      end: null,
    }),
    groupIds: [groupId],
  };
  const place = leaderNotePlace(arrow, { width: 0, height: size.height });
  if (!place) return undefined;
  const note = textElement(
    options.newId(),
    options,
    meta("leader", { role: "note" }),
    "",
    {
      width: 0,
      ...size,
    },
    {
      x: place.x,
      y: place.y,
      textAlign: place.textAlign,
      verticalAlign: "top",
      groupIds: [groupId],
    },
  );
  return [arrow, note];
}

// ── Revision cloud ──────────────────────────────────────────────────────────────────────────

export type { CloudShape } from "@/core/revisionCloud";

/** How far a cloud's scallops bulge out of its rectangle. */
export function cloudBulge(scallop = REVCLOUD_SCALLOP_UNITS): number {
  return scallop * REVCLOUD_BULGE_SHARE;
}

/** The scalloped outline around a rectangle, with the scallop size of limits.ts. */
export function revisionCloudShape(inner: Rect, scallop = REVCLOUD_SCALLOP_UNITS): CloudShape {
  return cloudOutline(inner, scallop, cloudBulge(scallop));
}

/**
 * The rectangle a cloud stands for, read off its outline: the box around its points, less the
 * bulge on every side. For a cloud as `revisionCloudShape` made it, that is the rectangle it was
 * made from; after Excalidraw has stretched it, it is the stretched one.
 */
export function cloudRectangle(element: SceneElement, scallop = REVCLOUD_SCALLOP_UNITS): Rect {
  const bulge = cloudBulge(scallop);
  const points = element.points ?? [];
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const point of points) {
    const px = point[0] ?? 0;
    const py = point[1] ?? 0;
    minX = Math.min(minX, px);
    minY = Math.min(minY, py);
    maxX = Math.max(maxX, px);
    maxY = Math.max(maxY, py);
  }
  if (points.length === 0) return { x: element.x, y: element.y, width: 0, height: 0 };
  // Rounded off far below anything visible, so that the arithmetic of making the outline and
  // reading it back cannot tip an edge from one count of scallops to the next.
  const steady = (value: number) => Math.round(value * 1e6) / 1e6;
  return {
    x: steady(element.x + minX + bulge),
    y: steady(element.y + minY + bulge),
    width: steady(maxX - minX - 2 * bulge),
    height: steady(maxY - minY - 2 * bulge),
  };
}

const near = (a: number, b: number) => Math.abs(a - b) <= REVCLOUD_TOLERANCE_UNITS;

/** Whether a cloud already has the outline its rectangle calls for. */
export function cloudMatches(element: SceneElement, shape: CloudShape): boolean {
  const points = element.points;
  if (!points || points.length !== shape.points.length) return false;
  if (!near(element.x, shape.x) || !near(element.y, shape.y)) return false;
  if (!near(element.width, shape.width) || !near(element.height, shape.height)) return false;
  return shape.points.every((wanted, index) => {
    const point = points[index];
    return near(point?.[0] ?? Number.NaN, wanted[0]) && near(point?.[1] ?? Number.NaN, wanted[1]);
  });
}

/** A revision cloud around the rectangle, as one closed line. */
export function revisionCloudElement(inner: Rect, options: AnnotationOptions): AnnotationElement {
  const shape = revisionCloudShape(inner);
  return {
    ...base("line", options.newId(), options, meta("revcloud")),
    ...shape,
    points: shape.points.map(([x, y]) => [x, y]),
    // A cloud draws the eye to a change: the board's usual weight, not a hairline.
    strokeWidth: 2,
    startArrowhead: null,
    endArrowhead: null,
    startBinding: null,
    endBinding: null,
    lastCommittedPoint: null,
  };
}

// ── Numbered balloon ────────────────────────────────────────────────────────────────────────

/** Excalidraw keeps this much room between a container's edge and its text. */
const BOUND_TEXT_PADDING = 5;

/**
 * The diameter a balloon needs for text this wide: Excalidraw wraps text in an ellipse at the
 * width of the square inside it, less its padding.
 */
export function balloonDiameter(textWidth: number): number {
  let diameter = BALLOON_DIAMETER_UNITS;
  while (Math.round((diameter / 2) * Math.SQRT2) - 2 * BOUND_TEXT_PADDING < Math.ceil(textWidth)) {
    diameter += 2;
  }
  return diameter;
}

/** The number a new balloon gets: one more than the highest on the board, or 1. */
export function nextBalloonNumber(elements: readonly SceneElement[]): number {
  let highest = 0;
  for (const element of elements) {
    if (element.isDeleted === true || element.type !== "ellipse") continue;
    const tag = readAnnotationMeta(element);
    if (tag?.kind === "balloon" && isBalloonNumber(tag.n)) highest = Math.max(highest, tag.n);
  }
  return highest + 1;
}

function isBalloonNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/**
 * A numbered balloon centred on a point. Undefined while the clean font cannot be measured yet.
 */
export function balloonElements(
  centre: Point,
  n: number,
  options: AnnotationOptions,
): AnnotationElement[] | undefined {
  const text = String(n);
  const size = options.measure(text, ANNOTATION_TEXT_SIZE);
  if (!size) return undefined;
  const diameter = balloonDiameter(size.width);
  const circleId = options.newId();
  const labelId = options.newId();
  const circle: AnnotationElement = {
    ...base("ellipse", circleId, options, meta("balloon", { n })),
    x: centre[0] - diameter / 2,
    y: centre[1] - diameter / 2,
    width: diameter,
    height: diameter,
    boundElements: [{ type: "text", id: labelId }],
  };
  const label = textElement(labelId, options, meta("balloon", { role: "number" }), text, size, {
    x: centre[0] - size.width / 2,
    y: centre[1] - size.height / 2,
    containerId: circleId,
  });
  return [circle, label];
}

/** A balloon on the canvas: its circle and the text bound to it. */
interface Balloon<T extends SceneElement> {
  readonly circle: T;
  readonly tag: AnnotationMeta;
  readonly label: T | undefined;
  /** Where it is in the drawing: earlier is lower. */
  readonly index: number;
}

/** What a balloon's text says, without spaces around it. */
export function balloonText(label: SceneElement | undefined): string | undefined {
  if (!label) return undefined;
  const element = loose(label);
  const text = typeof element.originalText === "string" ? element.originalText : element.text;
  return typeof text === "string" ? text.trim() : undefined;
}

/** Every balloon on the scene, in drawing order. */
export function findBalloons<T extends SceneElement>(elements: readonly T[]): Balloon<T>[] {
  const labels = new Map<string, T>();
  for (const element of elements) {
    const containerId = loose(element).containerId;
    if (element.type === "text" && element.isDeleted !== true && typeof containerId === "string") {
      labels.set(containerId, element);
    }
  }
  const found: Balloon<T>[] = [];
  elements.forEach((element, index) => {
    if (element.isDeleted === true || element.type !== "ellipse") return;
    const tag = readAnnotationMeta(element);
    if (tag?.kind !== "balloon" || !isBalloonNumber(tag.n)) return;
    found.push({ circle: element, tag, label: labels.get(element.id), index });
  });
  return found;
}

/** A balloon follows its number when its text says it. Otherwise the user has set its text. */
export function isAutomatic(balloon: Balloon<SceneElement>): boolean {
  return balloonText(balloon.label) === String(balloon.tag.n);
}

/**
 * The balloon with a new number: the circle's metadata, the text, and the circle's size if the
 * number needs more room. The centre stays where it is. Undefined while the text cannot be
 * measured.
 */
export function renumbered<T extends SceneElement>(
  balloon: Balloon<T>,
  n: number,
  measure: MeasureText,
): { circle: T; label: T } | undefined {
  const { circle, label, tag } = balloon;
  if (!label) return undefined;
  const text = String(n);
  const fontSize = typeof label.fontSize === "number" ? label.fontSize : ANNOTATION_TEXT_SIZE;
  const size = measure(text, fontSize);
  if (!size) return undefined;
  const centreX = circle.x + circle.width / 2;
  const centreY = circle.y + circle.height / 2;
  const needed = balloonDiameter(size.width);
  const width = Math.max(circle.width, needed);
  const height = Math.max(circle.height, needed);
  const { role: _role, ...kept } = tag;
  const nextCircle = {
    ...circle,
    customData: { ...loose(circle).customData, triya: { ...kept, n } },
    ...(width !== circle.width || height !== circle.height
      ? { x: centreX - width / 2, y: centreY - height / 2, width, height }
      : {}),
  };
  const nextLabel = {
    ...label,
    text,
    originalText: text,
    width: size.width,
    height: size.height,
    x: centreX - size.width / 2,
    y: centreY - size.height / 2,
  };
  return { circle: nextCircle, label: nextLabel };
}

/**
 * "Renumber balloons": the balloons that follow their number are numbered again 1, 2, 3 … in the
 * order of their numbers, which closes the gaps that deleting left. Balloons whose text the user
 * has set are left alone. Returns the same array when nothing changes or the text cannot be
 * measured yet.
 */
/**
 * How many balloons "Renumber balloons" would give a new number: those numbered automatically
 * whose number is not their place in the run 1, 2, 3… (UI-7 says it next to the tool).
 */
export function renumberCount(elements: readonly SceneElement[]): number {
  return findBalloons(elements)
    .filter(isAutomatic)
    .sort((a, b) => (a.tag.n ?? 0) - (b.tag.n ?? 0) || a.index - b.index)
    .filter((balloon, position) => balloon.tag.n !== position + 1).length;
}

export function renumberBalloons<T extends SceneElement>(
  elements: readonly T[],
  measure: MeasureText,
): readonly T[] {
  const automatic = findBalloons(elements)
    .filter(isAutomatic)
    .sort((a, b) => (a.tag.n ?? 0) - (b.tag.n ?? 0) || a.index - b.index);
  const replaced = new Map<string, T>();
  for (const [position, balloon] of automatic.entries()) {
    const n = position + 1;
    if (balloon.tag.n === n) continue;
    const next = renumbered(balloon, n, measure);
    if (!next) return elements;
    replaced.set(balloon.circle.id, next.circle);
    if (balloon.label) replaced.set(balloon.label.id, next.label);
  }
  if (replaced.size === 0) return elements;
  return elements.map((element) => replaced.get(element.id) ?? element);
}

// ── Placing ─────────────────────────────────────────────────────────────────────────────────

/** The sheet that wholly holds this rectangle, which an annotation drawn there belongs to. */
export function sheetAround(elements: readonly SceneElement[], rect: Rect): string | null {
  // The last in the sheet list wins, as the topmost frame does in Excalidraw.
  const holding = findSheets(elements).filter(
    ({ element }) =>
      rect.x >= element.x &&
      rect.y >= element.y &&
      rect.x + rect.width <= element.x + element.width &&
      rect.y + rect.height <= element.y + element.height,
  );
  return holding.at(-1)?.element.id ?? null;
}
