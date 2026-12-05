import type { Rect, SceneElement } from "@/core/sheets";
import { findSheets, rectOf, sheetName, sheetPaper } from "@/core/sheets";
import type { SheetMeta } from "@/core/triyaMeta";
import { withTriyaMeta } from "@/core/triyaMeta";
import type { ReconcileContext, SmartRule } from "./reconcile";

/** Sizes closer than this, in scene units, are the same size. */
const SAME = 0.01;

/**
 * The rectangle a sheet should have: the paper's shape, never smaller than the paper
 * (ARCHITECTURE §6.2). Returns the element's own rectangle, by identity, when it is right.
 *
 * After a resize the frame has whatever shape the user dragged. The side they moved decides the
 * new sheet scale, and the edges they did not move stay where they are.
 */
function settleRect(now: Rect, meta: SheetMeta, before: Rect | undefined): Rect | undefined {
  const paper = sheetPaper(meta);
  const expectedHeight = (now.width * paper.height) / paper.width;
  if (Math.abs(now.height - expectedHeight) <= SAME && now.width >= paper.width - SAME) {
    return undefined;
  }

  const byWidth = now.width / paper.width;
  const byHeight = now.height / paper.height;
  const widthMoved = before !== undefined && Math.abs(now.width - before.width) > SAME;
  const heightMoved = before !== undefined && Math.abs(now.height - before.height) > SAME;
  let scale = byWidth;
  // A top or bottom handle: only the height says what the user wants.
  if (heightMoved && !widthMoved) scale = byHeight;
  // A corner: the sheet grows to take in the whole of what was dragged out.
  if (heightMoved && widthMoved) scale = Math.max(byWidth, byHeight);
  scale = Math.max(1, scale);

  const width = paper.width * scale;
  const height = paper.height * scale;
  // An edge that moved was dragged, so the opposite one is the anchor.
  const leftMoved = before !== undefined && Math.abs(now.x - before.x) > SAME;
  const topMoved = before !== undefined && Math.abs(now.y - before.y) > SAME;
  return {
    x: leftMoved ? now.x + now.width - width : now.x,
    y: topMoved ? now.y + now.height - height : now.y,
    width,
    height,
  };
}

/**
 * Sheets (SHT-1, SHT-4): each sheet's frame keeps its paper's shape, is never smaller than the
 * paper, stands upright, and is named after its place in the sheet list. Sheets that share an
 * `order`, which happens when one is duplicated, are given orders of their own so that their
 * places no longer depend on how the drawing is stacked.
 */
export const sheetRule: SmartRule = {
  name: "sheet",
  apply<T extends SceneElement>(elements: readonly T[], context: ReconcileContext): readonly T[] {
    const sheets = findSheets(elements);
    if (sheets.length === 0) return elements;

    const orders = new Set(sheets.map((sheet) => sheet.meta.order));
    const renumber = orders.size !== sheets.length;

    const replaced = new Map<string, T>();
    for (const { element, meta, number } of sheets) {
      const changes: Record<string, unknown> = {};

      const name = sheetName(number, meta);
      if (element.name !== name) changes.name = name;

      if ((element.angle ?? 0) !== 0) changes.angle = 0;

      const rect = settleRect(rectOf(element), meta, context.settledSheets?.get(element.id));
      if (rect) Object.assign(changes, rect);

      if (renumber && meta.order !== number) {
        changes.customData = withTriyaMeta(element.customData, { ...meta, order: number });
      }

      if (Object.keys(changes).length > 0) replaced.set(element.id, { ...element, ...changes });
    }
    if (replaced.size === 0) return elements;
    return elements.map((element) => replaced.get(element.id) ?? element);
  },
};
