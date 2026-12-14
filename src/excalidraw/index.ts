/**
 * The Excalidraw adapter: the only folder that imports the Excalidraw runtime
 * (ARCHITECTURE §3 rule 2, §4.2). Everything else in the app goes through these exports.
 */
export type {
  BoardCanvasLoaderProps,
  BoardCanvasProps,
  CanvasMenuItem,
  InitialScene,
} from "./BoardCanvas";
export { BoardCanvas } from "./BoardCanvas";
export type {
  ActiveTool,
  CanvasApi,
  CanvasPointerDown,
  DrawingAids,
  NewCanvasFile,
  SceneSnapshot,
  SheetPicture,
  SheetPictureResult,
} from "./canvasApi";
export { CANVAS_LAYER_CLASS } from "./canvasLayer";
export { preloadBoardCanvas } from "./loader";
export type { ThumbnailPainter, ThumbnailPicture } from "./thumbnail";
export type * from "./types";
