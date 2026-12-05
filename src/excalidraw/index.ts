/**
 * The Excalidraw adapter: the only folder that imports the Excalidraw runtime
 * (ARCHITECTURE §3 rule 2, §4.2). Everything else in the app goes through these exports.
 */
export type { BoardCanvasLoaderProps, BoardCanvasProps, CanvasMenuItem } from "./BoardCanvas";
export { BoardCanvas } from "./BoardCanvas";
export type { CanvasApi } from "./canvasApi";
export { preloadBoardCanvas } from "./loader";
export type * from "./types";
