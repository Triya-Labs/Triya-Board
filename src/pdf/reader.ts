import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";

/**
 * Reads and draws a PDF with pdf.js, for the issue preview (REV-2): what the user confirms is
 * the generated file itself, not another drawing of the canvas.
 *
 * pdf.js and its worker are bundled with the app and precached; nothing is fetched from
 * anywhere else (PRV-1). This module is only ever loaded on demand (`loadPdfReader()`).
 */

export interface OpenedPdf {
  readonly pageCount: number;
  /** The size of a page in points. Pages are counted from 1. */
  pageSize(pageNumber: number): Promise<{ readonly width: number; readonly height: number }>;
  /**
   * Draws a page onto a canvas, `width` pixels wide; the canvas takes the page's shape. The
   * caller sets how large the canvas is shown.
   */
  renderPage(pageNumber: number, canvas: HTMLCanvasElement, width: number): Promise<void>;
  /** Frees the document. */
  close(): Promise<void>;
}

let worker: Worker | undefined;

/** The worker pdf.js parses in. One for the app; it is started when a PDF is first opened. */
function ensureWorker(): void {
  if (worker) return;
  // Built by the bundler into a file of the app's own, on the app's own origin.
  worker = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), {
    type: "module",
  });
  GlobalWorkerOptions.workerPort = worker;
}

export async function openPdf(bytes: ArrayBuffer): Promise<OpenedPdf> {
  ensureWorker();
  const task = getDocument({
    // pdf.js takes the buffer over, so it gets a copy: the caller still stores the original.
    data: new Uint8Array(bytes.slice(0)),
    // Nothing is fetched: no fonts, colour profiles or decoders from another place. What the
    // app generates needs none of them.
    useWorkerFetch: false,
    useWasm: false,
    useSystemFonts: true,
    disableWorkerRendering: true,
  });
  const document = await task.promise;
  return {
    pageCount: document.numPages,
    async pageSize(pageNumber) {
      const page = await document.getPage(pageNumber);
      const { width, height } = page.getViewport({ scale: 1 });
      return { width, height };
    },
    async renderPage(pageNumber, canvas, width) {
      const page = await document.getPage(pageNumber);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / natural.width });
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
    },
    close: () => task.destroy(),
  };
}
