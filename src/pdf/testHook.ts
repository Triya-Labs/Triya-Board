import type { DocumentIdentity } from "@/core/fileName";
import type { BuiltPdf } from "./types";

/** What the PDF fidelity suite (tests/golden) drives the PDF engine with. */
export interface PdfTestHook {
  /** Makes the PDF of the open board as it stands, without storing or downloading anything. */
  build(options: { identity: DocumentIdentity; draft: boolean }): Promise<BuiltPdf>;
  /** Draws one page of a PDF with pdf.js, `width` pixels wide, and answers with a PNG data URL. */
  drawPage(bytes: ArrayBuffer, pageNumber: number, width: number): Promise<string>;
}

declare global {
  interface Window {
    /** The PDF engine, exposed to the tests only when `__TRIYA_E2E__` is set. */
    __triyaPdf?: PdfTestHook;
  }
}
