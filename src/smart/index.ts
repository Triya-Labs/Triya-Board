/**
 * The smart layer (ARCHITECTURE §6): what makes ordinary Excalidraw elements behave as Triya
 * Board's sheets, title strips, stamps and annotations. The metadata types live in
 * `@/core/triyaMeta` and the geometry in `@/core/sheets`, where the pure code can reach them.
 */
export type { ReconcileContext, ReconcileResult, SmartRule, StripContext } from "./reconcile";
export { reconcile, SMART_RULES } from "./reconcile";
export type { ReconcileRunner, ReconcileRunnerOptions } from "./runner";
export { startReconcileRunner } from "./runner";
export type { NewPdfSheet, NewSheet } from "./sheetOps";
export {
  addPdfSheets,
  addSheet,
  changeSheetPaper,
  moveSheet,
  removeSheet,
  reorderSheets,
} from "./sheetOps";
export type { MeasureText, StripFields, StripRevision, TextSize } from "./titleStrip";
export { NO_REVISION, stripRoomMm } from "./titleStrip";
