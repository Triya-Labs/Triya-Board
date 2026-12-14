import { exportToCanvas } from "@excalidraw/excalidraw";
import { THUMBNAIL_HEIGHT_PX, THUMBNAIL_QUALITY, THUMBNAIL_WIDTH_PX } from "@/core/limits";
import type { StoredElement, StoredFile } from "@/core/model";
import { fitThumbnail } from "@/core/thumbnailFit";
import { storedFileToCanvasFile } from "./files";
import type { BinaryFiles } from "./types";

/**
 * Board thumbnails (UI-19, D-075): a picture of the whole board, sheets and scratch alike, drawn
 * by Excalidraw's own export, light, on white, fitted into a fixed frame. A raster picture, not
 * SVG: an SVG shown in an `<img>` cannot load the page's fonts, so its text would fall back to the
 * browser's, and an SVG of a large board is larger than the picture. Pictures in the drawing come
 * out as small as the thumbnail shows them.
 */

/** A thumbnail as storage keeps it. */
export interface ThumbnailPicture {
  readonly bytes: ArrayBuffer;
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
}

/** What draws thumbnails: these two functions, from the canvas chunk. */
export interface ThumbnailPainter {
  readonly renderThumbnail: typeof renderThumbnail;
  readonly renderStoredThumbnail: typeof renderStoredThumbnail;
}

/** Paper is white, and a thumbnail is light, whatever the theme (CAN-3; dark is a filter). */
const PAPER = "#ffffff";
/** Sheets do not clip what crosses their edge, as on the canvas (SHT-6). */
const FRAMES = { enabled: true, name: true, outline: true, clip: false } as const;

/** Draws a thumbnail of these elements, or undefined when there is nothing to draw. */
export async function renderThumbnail(
  elements: readonly StoredElement[],
  files: BinaryFiles,
): Promise<ThumbnailPicture | undefined> {
  const visible = elements.filter((element) => element.isDeleted !== true);
  if (visible.length === 0) return undefined;
  type ExportOptions = Parameters<typeof exportToCanvas>[0];
  const drawing = await exportToCanvas({
    elements: visible as unknown as ExportOptions["elements"],
    appState: {
      exportBackground: true,
      viewBackgroundColor: PAPER,
      exportWithDarkMode: false,
      frameRendering: FRAMES,
    } as unknown as ExportOptions["appState"],
    files,
    exportPadding: 0,
    getDimensions: (width: number, height: number) => {
      const fit = fitThumbnail(width, height);
      return { width: fit.width, height: fit.height, scale: fit.scale };
    },
  });

  const picture = document.createElement("canvas");
  picture.width = THUMBNAIL_WIDTH_PX;
  picture.height = THUMBNAIL_HEIGHT_PX;
  const context = picture.getContext("2d");
  if (!context) return undefined;
  context.fillStyle = PAPER;
  context.fillRect(0, 0, picture.width, picture.height);
  context.drawImage(
    drawing,
    Math.round((picture.width - drawing.width) / 2),
    Math.round((picture.height - drawing.height) / 2),
  );
  // Both canvases go now: a large board's drawing can hold many megabytes until collected.
  drawing.width = 0;
  drawing.height = 0;

  const blob = await new Promise<Blob | null>((resolve) =>
    // WebP where the browser writes it; Safari answers with PNG instead.
    picture.toBlob(resolve, "image/webp", THUMBNAIL_QUALITY),
  );
  picture.width = 0;
  picture.height = 0;
  if (!blob) return undefined;
  return {
    bytes: await blob.arrayBuffer(),
    mimeType: blob.type || "image/png",
    width: THUMBNAIL_WIDTH_PX,
    height: THUMBNAIL_HEIGHT_PX,
  };
}

/** The same for a board read from storage: its draft's elements and the pictures it uses. */
export async function renderStoredThumbnail(
  elements: readonly StoredElement[],
  stored: readonly StoredFile[],
): Promise<ThumbnailPicture | undefined> {
  const now = Date.now();
  const files = await Promise.all(stored.map((file) => storedFileToCanvasFile(file, now)));
  return renderThumbnail(
    elements,
    Object.fromEntries(files.map((file) => [file.id, file])) as unknown as BinaryFiles,
  );
}
