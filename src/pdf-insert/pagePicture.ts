import { sha256Hex } from "@/core/hash";
import type { PageRegion, RenderPlan } from "@/core/pdfInsert";
import { renderPlan } from "@/core/pdfInsert";
import type { OpenedPdf } from "@/pdf/reader";

/**
 * One page of a PDF, or a region of one, as a picture (IN-5, IN-6, IN-7): drawn by pdf.js at the
 * sharpness the policy gives it, encoded as PNG, and named by the SHA-256 of its bytes, so the
 * same page at the same settings is the same file.
 */

/** The picture as the canvas takes it (the adapter's `NewCanvasFile`). */
export interface PictureFile {
  readonly id: string;
  readonly dataURL: string;
  readonly mimeType: "image/png";
}

/** One page drawn as a picture. */
export interface PagePicture {
  readonly file: PictureFile;
  readonly bytes: number;
  readonly plan: RenderPlan;
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The page could not be encoded as a picture"));
    }, "image/png");
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("The picture could not be read"));
    reader.readAsDataURL(blob);
  });
}

/** Draws a page or region as a PNG at the sharpness the policy gives it (IN-5, IN-6, IN-7). */
export async function drawPagePicture(pdf: OpenedPdf, region: PageRegion): Promise<PagePicture> {
  const plan = renderPlan(region);
  const crop = region.crop ?? { x: 0, y: 0, ...region.page };
  const canvas = document.createElement("canvas");
  try {
    await pdf.renderRegion(region.pageNumber, canvas, crop, plan.pixelWidth, plan.pixelHeight);
    const blob = await canvasToPng(canvas);
    const id = await sha256Hex(blob);
    return {
      file: { id, dataURL: await blobToDataUrl(blob), mimeType: "image/png" },
      bytes: blob.size,
      plan,
    };
  } finally {
    // Tens of megabytes of pixels; given back at once (iPad Safari keeps them otherwise).
    canvas.width = 0;
    canvas.height = 0;
  }
}
