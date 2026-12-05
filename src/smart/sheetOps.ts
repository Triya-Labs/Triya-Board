import type { Rect, SceneElement } from "@/core/sheets";
import { elementsToAdopt, findSheets, paperSize, sheetScale } from "@/core/sheets";
import type { SheetMeta, SheetOrientation, SheetSize } from "@/core/triyaMeta";
import { withTriyaMeta } from "@/core/triyaMeta";
import type { ReconcileContext } from "./reconcile";
import { reconcile } from "./reconcile";

/**
 * What the user can do to sheets, as pure functions from one scene to the next (SHT-1, SHT-4).
 * Each result is already reconciled, so that one action is one step in the undo history: the
 * new order, the new names and the title strips arrive together and leave together. `context` is
 * what the reconciler should know about the board; without it the strips are left for its next
 * run.
 *
 * `elements` is always the scene without deleted elements, in drawing order.
 */

export interface NewSheet {
  /** The id the new frame gets. */
  readonly id: string;
  readonly size: SheetSize;
  readonly orientation: SheetOrientation;
  /** Where the frame goes. Its shape is the paper's; a larger one gives a sheet scale above 1. */
  readonly rect: Rect;
}

/**
 * Adds a sheet at the end of the sheet list. Shapes that lie wholly inside it and belong to no
 * frame become its frame's children, so they move with it.
 */
export function addSheet(
  elements: readonly SceneElement[],
  sheet: NewSheet,
  context: ReconcileContext = {},
): readonly SceneElement[] {
  const sheets = findSheets(elements);
  const lastOrder = sheets.reduce((max, found) => Math.max(max, found.meta.order), 0);
  const meta: SheetMeta = {
    v: 1,
    kind: "sheet",
    size: sheet.size,
    orientation: sheet.orientation,
    order: lastOrder + 1,
  };
  const adopted = new Set(elementsToAdopt(elements, sheet.rect));
  const frame: SceneElement = {
    id: sheet.id,
    type: "frame",
    ...sheet.rect,
    angle: 0,
    // The reconciler names it.
    name: null,
    frameId: null,
    groupIds: [],
    customData: withTriyaMeta(undefined, meta),
  };
  // The frame goes on top of the drawing, which is also where Excalidraw wants a frame: after
  // its children.
  const next = [
    ...elements.map((element) =>
      adopted.has(element.id) ? { ...element, frameId: sheet.id } : element,
    ),
    frame,
  ];
  return reconcile(next, context).elements;
}

/** Writes the sheet list in the given order. Ids that are not sheets are ignored. */
export function reorderSheets(
  elements: readonly SceneElement[],
  orderedIds: readonly string[],
  context: ReconcileContext = {},
): readonly SceneElement[] {
  const sheets = findSheets(elements);
  const known = new Set(sheets.map((sheet) => sheet.element.id));
  const wanted = orderedIds.filter((id) => known.has(id));
  // Sheets the caller did not mention keep their relative order, after the ones it did.
  const rest = sheets.map((sheet) => sheet.element.id).filter((id) => !wanted.includes(id));
  const position = new Map([...wanted, ...rest].map((id, index) => [id, index + 1]));
  const metas = new Map(sheets.map((sheet) => [sheet.element.id, sheet.meta]));

  const next = elements.map((element) => {
    const order = position.get(element.id);
    const meta = metas.get(element.id);
    if (order === undefined || meta === undefined || meta.order === order) return element;
    return { ...element, customData: withTriyaMeta(element.customData, { ...meta, order }) };
  });
  return reconcile(next, context).elements;
}

/** Moves a sheet one place up (-1) or down (+1) the sheet list. */
export function moveSheet(
  elements: readonly SceneElement[],
  sheetId: string,
  by: -1 | 1,
  context: ReconcileContext = {},
): readonly SceneElement[] {
  const ids = findSheets(elements).map((sheet) => sheet.element.id);
  const from = ids.indexOf(sheetId);
  const to = from + by;
  if (from < 0 || to < 0 || to >= ids.length) return elements;
  ids.splice(to, 0, ...ids.splice(from, 1));
  return reorderSheets(elements, ids, context);
}

/**
 * Gives an existing sheet another paper size or orientation. Its top-left corner and its sheet
 * scale stay as they are.
 */
export function changeSheetPaper(
  elements: readonly SceneElement[],
  sheetId: string,
  size: SheetSize,
  orientation: SheetOrientation,
  context: ReconcileContext = {},
): readonly SceneElement[] {
  const sheet = findSheets(elements).find((found) => found.element.id === sheetId);
  if (!sheet) return elements;
  if (sheet.meta.size === size && sheet.meta.orientation === orientation) return elements;
  const scale = sheetScale(sheet.element.width, sheet.meta);
  const paper = paperSize(size, orientation);
  // A named size replaces whatever paper the sheet had, also a custom one.
  const { paper: _custom, source: _source, ...kept } = sheet.meta;
  const meta: SheetMeta = { ...kept, size, orientation };
  const next = elements.map((element) =>
    element.id === sheetId
      ? {
          ...element,
          width: paper.width * scale,
          height: paper.height * scale,
          customData: withTriyaMeta(element.customData, meta),
        }
      : element,
  );
  return reconcile(next, context).elements;
}

/**
 * Removes a sheet. Its content stays on the canvas, as scratch, exactly as when a frame is
 * deleted in Excalidraw.
 */
export function removeSheet(
  elements: readonly SceneElement[],
  sheetId: string,
  context: ReconcileContext = {},
): readonly SceneElement[] {
  if (!findSheets(elements).some((sheet) => sheet.element.id === sheetId)) return elements;
  const next = elements
    .filter((element) => element.id !== sheetId)
    .map((element) => (element.frameId === sheetId ? { ...element, frameId: null } : element));
  return reconcile(next, context).elements;
}
