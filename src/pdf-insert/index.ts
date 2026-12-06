/**
 * PDF page insert (IN-1 … IN-7, ARCHITECTURE §9): the dialog and what it does. The editor loads
 * this when the dialog is first asked for; pdf.js is loaded when a PDF is opened in it. Neither
 * is part of the editor's start (PERF-1).
 */
export type { InsertModeStore, InsertPdfDialogProps } from "./InsertPdfDialog";
export { InsertPdfDialog } from "./InsertPdfDialog";
export type { InsertRequest, InsertResult } from "./insertPages";
