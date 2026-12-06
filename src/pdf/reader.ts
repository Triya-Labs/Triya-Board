import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";

/**
 * Reads and draws a PDF with pdf.js: for the issue preview (REV-2), where what the user confirms
 * is the generated file itself, and for inserting pages of other PDFs (IN-1).
 *
 * pdf.js and its worker are bundled with the app and precached; nothing is fetched from
 * anywhere else (PRV-1). What pdf.js needs for PDFs made elsewhere (character maps, the standard
 * fonts, the image decoders) is copied into the app's own files at build time, under
 * `/pdfjs/`, and precached too. This module is only ever loaded on demand.
 */

/** A region of a page in points, from its top-left corner. */
export interface PageRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Why a PDF could not be opened, in terms the user can act on. */
export type PdfProblem = "password" | "damaged";

export class PdfOpenError extends Error {
  constructor(
    readonly problem: PdfProblem,
    cause: unknown,
  ) {
    super(problem === "password" ? "The PDF is protected by a password" : "The PDF is damaged", {
      cause,
    });
    this.name = "PdfOpenError";
  }
}

export interface OpenPdfOptions {
  /**
   * A PDF made elsewhere, which may use fonts it does not carry, character maps, and pictures
   * in formats only the decoders read. They come from the app's own files.
   */
  readonly foreign?: boolean;
}

export interface OpenedPdf {
  readonly pageCount: number;
  /** The size of a page in points. Pages are counted from 1. */
  pageSize(pageNumber: number): Promise<{ readonly width: number; readonly height: number }>;
  /**
   * Draws a page onto a canvas, `width` pixels wide; the canvas takes the page's shape. The
   * caller sets how large the canvas is shown.
   */
  renderPage(pageNumber: number, canvas: HTMLCanvasElement, width: number): Promise<void>;
  /**
   * Draws a region of a page so that it fills a canvas of exactly this many pixels. The page's
   * resources are let go afterwards, so a long document does not fill the memory.
   */
  renderRegion(
    pageNumber: number,
    canvas: HTMLCanvasElement,
    region: PageRect,
    pixelWidth: number,
    pixelHeight: number,
  ): Promise<void>;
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

/** Where the build puts what pdf.js needs for PDFs made elsewhere (scripts/copy-excalidraw-assets.ts). */
const ASSETS = "/pdfjs/";

export async function openPdf(
  bytes: ArrayBuffer,
  options: OpenPdfOptions = {},
): Promise<OpenedPdf> {
  ensureWorker();
  const task = getDocument({
    // pdf.js takes the buffer over, so it gets a copy: the caller still stores the original.
    data: new Uint8Array(bytes.slice(0)),
    // The page reads what it needs from the app's own files; the worker fetches nothing.
    useWorkerFetch: false,
    disableWorkerRendering: true,
    ...(options.foreign
      ? {
          // The same fonts on every device: the ones that come with pdf.js, not the system's.
          useSystemFonts: false,
          standardFontDataUrl: `${ASSETS}standard_fonts/`,
          cMapUrl: `${ASSETS}cmaps/`,
          cMapPacked: true,
          useWasm: true,
          wasmUrl: `${ASSETS}wasm/`,
        }
      : {
          // What the app generates needs no fonts, colour profiles or decoders from elsewhere.
          useWasm: false,
          useSystemFonts: true,
        }),
  });
  let document: Awaited<typeof task.promise>;
  try {
    document = await task.promise;
  } catch (error) {
    const name = (error as { name?: unknown } | null)?.name;
    if (name === "PasswordException") throw new PdfOpenError("password", error);
    if (name === "InvalidPDFException" || name === "FormatError") {
      throw new PdfOpenError("damaged", error);
    }
    throw error;
  }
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
    async renderRegion(pageNumber, canvas, region, pixelWidth, pixelHeight) {
      const page = await document.getPage(pageNumber);
      try {
        const scale = pixelWidth / region.width;
        const viewport = page.getViewport({ scale });
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        // The page is drawn moved, so that the region's corner is the canvas's corner; what is
        // outside the region falls off the canvas and is never drawn.
        await page.render({
          canvas,
          viewport,
          transform: [1, 0, 0, 1, -region.x * scale, -region.y * scale],
        }).promise;
      } finally {
        page.cleanup();
      }
    },
    close: () => task.destroy(),
  };
}
