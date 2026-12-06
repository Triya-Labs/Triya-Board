import { SHEET_FIT_MARGIN_MM } from "./limits";
import type { PaperFamily, Rect, SceneElement, SheetChoice } from "./sheets";
import { boundsOfElements, fitSheet, isContent, mmToUnits, paperSize } from "./sheets";
import type { SheetMeta } from "./triyaMeta";
import { withTriyaMeta } from "./triyaMeta";

/**
 * A PDF of a board without sheets (OUT-4): everything on it, or what is selected, on one page of
 * a chosen paper. The page is a sheet that exists only for the export (ARCHITECTURE §8.4): it is
 * never put on the canvas and never stored.
 */

/** What goes on the page. */
export type CasualScope = "everything" | "selection";

/** The id of the sheet that exists only for the export. No element of a board has it. */
export const CASUAL_SHEET_ID = "triya-casual-export";

/** The fields of an element that tie it to others. */
interface Ties {
  readonly containerId?: string | null;
  readonly boundElements?: readonly { readonly id: string; readonly type: string }[] | null;
}

const tiesOf = (element: SceneElement): Ties => element as SceneElement & Ties;

/**
 * The elements a casual export prints, in drawing order.
 *
 * A selection is taken as the user means it: a shape or arrow comes with its label, a label with
 * what it labels, and a frame with what is in it. Frames themselves never print.
 */
export function casualContent<T extends SceneElement>(
  elements: readonly T[],
  scope: CasualScope,
  selectedIds: readonly string[] = [],
): T[] {
  const content = elements.filter(isContent);
  if (scope === "everything") return content;

  const chosen = new Set(selectedIds);
  const byId = new Map(elements.map((element) => [element.id, element]));
  const wanted = new Set<string>();
  for (const element of content) {
    const inChosenFrame = typeof element.frameId === "string" && chosen.has(element.frameId);
    if (chosen.has(element.id) || inChosenFrame) wanted.add(element.id);
  }
  for (const id of [...wanted]) {
    const element = byId.get(id);
    if (!element) continue;
    const ties = tiesOf(element);
    // A label comes with what it labels …
    if (typeof ties.containerId === "string") wanted.add(ties.containerId);
  }
  for (const id of [...wanted]) {
    const element = byId.get(id);
    if (!element) continue;
    // … and what has a label comes with it.
    for (const bound of tiesOf(element).boundElements ?? []) {
      if (bound.type === "text") wanted.add(bound.id);
    }
  }
  return content.filter((element) => wanted.has(element.id));
}

/** The paper offered first: the one on which the content prints largest (as SHT-5 picks it). */
export function casualSuggestion(
  content: readonly SceneElement[],
  prefer: PaperFamily = "iso",
): SheetChoice | undefined {
  const bounds = boundsOfElements(content);
  if (!bounds) return undefined;
  const { size, orientation } = fitSheet(bounds, prefer);
  return { size, orientation };
}

/** A page of this paper around the content, and how much the content is reduced to fit on it. */
export interface CasualPage {
  /** The page on the canvas, in scene units. */
  readonly rect: Rect;
  /** The sheet scale k ≥ 1. At 1 the content prints at its drawn size. */
  readonly scale: number;
}

/**
 * Puts the content in the middle of a page of the chosen paper. Content that is larger than the
 * paper inside its margins is reduced until it fits; smaller content is not enlarged, as on any
 * sheet.
 */
export function casualPage(
  bounds: Rect,
  choice: SheetChoice,
  marginMm: number = SHEET_FIT_MARGIN_MM,
): CasualPage {
  const paper = paperSize(choice.size, choice.orientation);
  const margin = mmToUnits(marginMm);
  const scale = Math.max(
    1,
    bounds.width / (paper.width - 2 * margin),
    bounds.height / (paper.height - 2 * margin),
  );
  const width = paper.width * scale;
  const height = paper.height * scale;
  return {
    scale,
    rect: {
      x: bounds.x + bounds.width / 2 - width / 2,
      y: bounds.y + bounds.height / 2 - height / 2,
      width,
      height,
    },
  };
}

/**
 * The scene the PDF engine is given: the content and, around it, the sheet that exists only for
 * this export. Undefined when there is nothing to print.
 */
export function casualScene(
  content: readonly SceneElement[],
  choice: SheetChoice,
): { readonly elements: readonly SceneElement[]; readonly page: CasualPage } | undefined {
  const bounds = boundsOfElements(content);
  if (!bounds) return undefined;
  const page = casualPage(bounds, choice);
  const meta: SheetMeta = {
    v: 1,
    kind: "sheet",
    size: choice.size,
    orientation: choice.orientation,
    order: 1,
  };
  const sheet: SceneElement = {
    id: CASUAL_SHEET_ID,
    type: "frame",
    ...page.rect,
    angle: 0,
    name: null,
    frameId: null,
    groupIds: [],
    customData: withTriyaMeta(undefined, meta),
  };
  return { elements: [...content, sheet], page };
}
