import {
  THUMBNAIL_HEIGHT_PX,
  THUMBNAIL_MARGIN_PX,
  THUMBNAIL_MAX_SCALE,
  THUMBNAIL_WIDTH_PX,
} from "./limits";

/*
 * Kept apart from `thumbnails.ts`: only the canvas chunk draws pictures, and this way nothing of
 * the rest of thumbnails is fetched with the canvas at start-up (PERF-1).
 */

/** Where the drawing goes in the picture. All numbers are pixels of the picture. */
export interface ThumbnailFit {
  /** Picture pixels per drawing unit. */
  readonly scale: number;
  /** The drawing's size in the picture. */
  readonly width: number;
  readonly height: number;
  /** The drawing's top-left corner in the picture: it is centred. */
  readonly x: number;
  readonly y: number;
}

/**
 * Fits a drawing of this size into the picture with a margin, centred. A small drawing is not
 * enlarged past `THUMBNAIL_MAX_SCALE`, so a few shapes look like a few shapes, not a poster.
 */
export function fitThumbnail(drawingWidth: number, drawingHeight: number): ThumbnailFit {
  const room = {
    width: THUMBNAIL_WIDTH_PX - 2 * THUMBNAIL_MARGIN_PX,
    height: THUMBNAIL_HEIGHT_PX - 2 * THUMBNAIL_MARGIN_PX,
  };
  const w = Math.max(drawingWidth, 1);
  const h = Math.max(drawingHeight, 1);
  const scale = Math.min(room.width / w, room.height / h, THUMBNAIL_MAX_SCALE);
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  return {
    scale,
    width,
    height,
    x: Math.round((THUMBNAIL_WIDTH_PX - width) / 2),
    y: Math.round((THUMBNAIL_HEIGHT_PX - height) / 2),
  };
}
