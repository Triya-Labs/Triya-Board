/**
 * PDF output (OUT-2, OUT-3, REV-9, ARCHITECTURE §8) and the reader the issue preview shows a
 * generated PDF with (REV-2). Both engines are heavy and are fetched only when they are first
 * used: nothing here is part of the editor's start (PERF-1).
 */
export type { CrossingOnPage } from "./geometry";
export { crossingOnPage, rasterPixelSize, toPagePoint } from "./geometry";
export type { OpenedPdf } from "./reader";
export type {
  BuiltPdf,
  DrawnElement,
  EmitterKind,
  FontFaceSource,
  PdfPage,
  PdfRequest,
  PrintTools,
  RasteriseSheet,
  SheetImage,
  SheetImageRequest,
  SheetSvgRequest,
  SourceImage,
  TextStyle,
  TextTools,
  VectoriseSheet,
} from "./types";
export { NoSheetsError, PDF_ENGINE } from "./types";

/** Fetches the engine that writes PDFs (jsPDF, svg2pdf.js, fontkit). */
export const loadPdfEngine = () => import("./document");

/** Fetches the engine that reads and draws PDFs (pdf.js). */
export const loadPdfReader = () => import("./reader");
