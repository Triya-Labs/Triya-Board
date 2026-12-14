import { nearestPaper } from "@/core/pdfInsert";
import type { Rect, SceneElement, Size } from "@/core/sheets";
import { elementsToAdopt, findSheets, paperSize, sheetScale } from "@/core/sheets";
import type { SheetBackgroundMeta, SheetMeta, SheetOrientation, SheetSize } from "@/core/triyaMeta";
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

/** A sheet made from a PDF page (IN-3). */
export interface NewPdfSheet {
  /** The id the new frame gets. */
  readonly id: string;
  /** The id the picture of the page gets. */
  readonly backgroundId: string;
  /** The picture's file on the canvas. */
  readonly fileId: string;
  /** The page, or the region of it, in points: the sheet's paper, to the point. */
  readonly paper: Size;
  /** Where the frame goes, at sheet scale 1. */
  readonly rect: Rect;
}

/**
 * Adds a sheet for each PDF page, in the given order, at the end of the sheet list (IN-3). Each
 * has the page's exact size, the page's picture behind it, locked, and a stamp in place of the
 * title strip (TTL-4), which the reconciler adds.
 */
export function addPdfSheets(
  elements: readonly SceneElement[],
  sheets: readonly NewPdfSheet[],
  context: ReconcileContext = {},
): readonly SceneElement[] {
  let order = findSheets(elements).reduce((max, found) => Math.max(max, found.meta.order), 0);
  const added: SceneElement[] = [];
  for (const sheet of sheets) {
    order += 1;
    const named = nearestPaper(sheet.paper);
    const meta: SheetMeta = {
      v: 1,
      kind: "sheet",
      size: named.size,
      orientation: named.orientation,
      order,
      paper: { widthPt: sheet.paper.width, heightPt: sheet.paper.height },
      source: "pdf",
    };
    const background: SheetBackgroundMeta = { v: 1, kind: "sheetBackground", sheetId: sheet.id };
    const picture: SceneElement & Readonly<Record<string, unknown>> = {
      id: sheet.backgroundId,
      type: "image",
      ...sheet.rect,
      angle: 0,
      fileId: sheet.fileId,
      status: "saved",
      scale: [1, 1],
      crop: null,
      locked: true,
      frameId: sheet.id,
      groupIds: [],
      customData: withTriyaMeta(undefined, background),
    };
    const frame: SceneElement = {
      id: sheet.id,
      type: "frame",
      ...sheet.rect,
      angle: 0,
      name: null,
      frameId: null,
      groupIds: [],
      customData: withTriyaMeta(undefined, meta),
    };
    // The page lies under everything drawn on it later; the frame goes after its child.
    added.push(picture, frame);
  }
  return reconcile([...elements, ...added], context).elements;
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

/** Moves a sheet `by` places up (negative) or down (positive) the sheet list; past either end, nothing. */
export function moveSheet(
  elements: readonly SceneElement[],
  sheetId: string,
  by: number,
  context: ReconcileContext = {},
): readonly SceneElement[] {
  const ids = findSheets(elements).map((sheet) => sheet.element.id);
  const from = ids.indexOf(sheetId);
  const to = from + Math.trunc(by);
  if (from < 0 || to === from || to < 0 || to >= ids.length) return elements;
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
  // A sheet made from a PDF page has the page's size: another paper would stretch the page.
  if (sheet.meta.source === "pdf") return elements;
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
