import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { AppState, BinaryFiles, NonDeletedExcalidrawElement } from "./types";

/**
 * The narrow, typed view of the canvas that features use. Nothing outside `src/excalidraw` sees
 * Excalidraw's own imperative API (ARCHITECTURE §4.2). It grows as phases need more.
 */
export interface CanvasApi {
  /** Elements currently on the canvas, in z-order, without deleted ones. */
  getElements(): readonly NonDeletedExcalidrawElement[];
  getAppState(): Readonly<AppState>;
  /** Binary files (images) referenced by elements. */
  getFiles(): BinaryFiles;
  /**
   * Calls `listener` whenever the scene changes. Returns a function that stops listening.
   * Listeners must be cheap: this can fire while the pointer is moving.
   */
  onChange(listener: () => void): () => void;
  /**
   * Calls `listener` after each pointer-up, when the scene has settled. This is where work that
   * must never run mid-drag is triggered. Returns a function that stops listening.
   */
  onPointerUp(listener: () => void): () => void;
  /** Scrolls and zooms so that everything on the canvas is visible. */
  scrollToContent(): void;
}

export function createCanvasApi(api: ExcalidrawImperativeAPI): CanvasApi {
  return {
    getElements: () => api.getSceneElements(),
    getAppState: () => api.getAppState(),
    getFiles: () => api.getFiles(),
    onChange: (listener) => api.onChange(() => listener()),
    onPointerUp: (listener) => api.onPointerUp(() => listener()),
    scrollToContent: () => api.scrollToContent(undefined, { fitToContent: true }),
  };
}
