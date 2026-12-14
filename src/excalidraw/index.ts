/**
 * The Excalidraw adapter: the only folder that imports the Excalidraw runtime
 * (ARCHITECTURE §3 rule 2, §4.2). Everything else in the app goes through these exports.
 */
export type {
  BoardCanvasLoaderProps,
  BoardCanvasProps,
  CanvasMenuGroup,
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
export type { DockContent } from "./Dock";
export type { DockMemory, DockMode, DockTab } from "./dock";
export { DEFAULT_DOCK_MEMORY, dockTabLabel, parseDockMemory } from "./dock";
export { preloadBoardCanvas } from "./loader";
export type { ThumbnailPainter, ThumbnailPicture } from "./thumbnail";
export type { TopRowRoom } from "./topRow";
export { measureTopRow, watchTopRow } from "./topRow";
export type * from "./types";
