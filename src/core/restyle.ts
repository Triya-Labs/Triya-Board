import type { StyleMode } from "./style";
import { styleAppState } from "./style";
import { readTriyaMeta } from "./triyaMeta";

/*
 * What switching the drawing style does to the selection (CAN-2, DECISIONS D-112). Kept apart
 * from `style.ts`, which the app shell loads: only the canvas needs this.
 */

/**
 * Excalidraw's numbers for rounded corners: a rectangle's radius adapts to its size, a
 * diamond's is a share of it. Part of its file format, like the font numbers in `style.ts`.
 */
export const ROUNDNESS_PROPORTIONAL = 2;
export const ROUNDNESS_ADAPTIVE = 3;

/** The fields of an element a style change reads. */
export interface StyledElement {
  readonly id: string;
  readonly type: string;
  readonly isDeleted?: boolean;
  readonly locked?: boolean;
  readonly containerId?: string | null;
  readonly roughness?: number;
  readonly roundness?: { readonly type: number } | null;
  readonly fontFamily?: number;
  readonly customData?: Readonly<Record<string, unknown>> | undefined;
}

/** What switching the style does to the selection (CAN-2, DECISIONS D-112). */
export interface Restyle {
  /** The new fields of each shape that changes, by id: sloppiness and corners. */
  readonly shapes: ReadonlyMap<string, Readonly<Record<string, unknown>>>;
  /** The text elements that get the mode's font. Their size must be worked out again. */
  readonly texts: readonly string[];
  /** The font the texts get. */
  readonly fontFamily: number;
}

const SKETCHABLE: ReadonlySet<string> = new Set([
  "rectangle",
  "diamond",
  "ellipse",
  "line",
  "arrow",
]);

/**
 * What switching to `mode` changes in the selected elements: their sloppiness, the corners of
 * rectangles and diamonds, and the font of their text, including the text inside a selected
 * shape. Locked elements and the app's own (sheets, title strips, stamps, annotations, which
 * are always clean) are left alone, and so is text inside them.
 */
export function restyleSelection(
  elements: readonly StyledElement[],
  selectedIds: ReadonlySet<string>,
  mode: StyleMode,
): Restyle {
  const { currentItemRoughness: roughness, currentItemFontFamily: fontFamily } =
    styleAppState(mode);
  const byId = new Map(elements.map((element) => [element.id, element]));
  const ownOrLocked = (element: StyledElement) =>
    element.locked === true || readTriyaMeta(element) !== undefined;
  const shapes = new Map<string, Readonly<Record<string, unknown>>>();
  const texts: string[] = [];
  for (const element of elements) {
    if (element.isDeleted || ownOrLocked(element)) continue;
    const container = element.containerId ? byId.get(element.containerId) : undefined;
    if (container && ownOrLocked(container)) continue;
    const chosen = selectedIds.has(element.id) || (container && selectedIds.has(container.id));
    if (!chosen) continue;
    if (element.type === "text") {
      if (element.fontFamily !== fontFamily) texts.push(element.id);
      continue;
    }
    if (!SKETCHABLE.has(element.type)) continue;
    const changes: Record<string, unknown> = {};
    if (element.roughness !== roughness) changes.roughness = roughness;
    if (element.type === "rectangle" || element.type === "diamond") {
      const kind = element.type === "rectangle" ? ROUNDNESS_ADAPTIVE : ROUNDNESS_PROPORTIONAL;
      const roundness = mode === "clean" ? null : { type: kind };
      if ((element.roundness?.type ?? null) !== (roundness?.type ?? null)) {
        changes.roundness = roundness;
      }
    }
    if (Object.keys(changes).length > 0) shapes.set(element.id, changes);
  }
  return { shapes, texts, fontFamily };
}
