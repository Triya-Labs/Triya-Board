/**
 * Sheets (SHT-1 … SHT-6) and their title strips (TTL-1 … TTL-3): placing them, the sheet list,
 * fitting one around content, the overlay that dims what crosses out of a sheet, the choice of
 * strip and the author's name. The editor loads this once the canvas is up;
 * it is not part of the app's start (PERF-1).
 */
export type {
  FitProposal,
  PdfPage,
  SheetChoiceStore,
  SheetsController,
  SheetsControllerOptions,
  SheetsState,
  StripBoard,
  StripState,
  StripStore,
} from "./controller";
export { createSheetsController } from "./controller";
export { SheetOverlay } from "./SheetOverlay";
export { SheetsTab } from "./SheetsTab";
export { fitSheetAroundContent, SheetsUi } from "./SheetsUi";
