/**
 * Sheets (SHT-1 … SHT-6): placing them, the sheet list, fitting one around content, and the
 * overlay that dims what crosses out of a sheet. The editor loads this once the canvas is up;
 * it is not part of the app's start (PERF-1).
 */
export type {
  FitProposal,
  SheetChoiceStore,
  SheetsController,
  SheetsControllerOptions,
  SheetsState,
} from "./controller";
export { createSheetsController } from "./controller";
export { SheetOverlay } from "./SheetOverlay";
export { fitSheetAroundContent, SheetsUi } from "./SheetsUi";
