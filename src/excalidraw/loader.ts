import { configureExcalidrawAssetPath } from "./assetPath";
import type { BoardCanvasProps } from "./BoardCanvas";
import { installFontOriginGuard } from "./fontGuard";

/**
 * Downloads the canvas (Excalidraw) on demand. This module is free of React and of the Excalidraw
 * runtime, so the app's tiny entry script can import it and start the download at once.
 */
export type CanvasComponent = (props: BoardCanvasProps) => React.JSX.Element;

type CanvasModule = typeof import("./ExcalidrawCanvas");

let loading: Promise<CanvasModule> | undefined;
let loaded: CanvasComponent | undefined;

/** The canvas component if it has already been downloaded. */
export function loadedBoardCanvas(): CanvasComponent | undefined {
  return loaded;
}

function loadCanvasModule(): Promise<CanvasModule> {
  if (!loading) {
    // Both must happen before the library loads, or it would look for its fonts on a CDN.
    configureExcalidrawAssetPath();
    installFontOriginGuard();
    const attempt = import("./ExcalidrawCanvas").then((module) => {
      loaded = module.default;
      return module;
    });
    loading = attempt;
    // A failed download must be retried by the next caller, not remembered for ever.
    attempt.catch(() => {
      if (loading === attempt) loading = undefined;
    });
  }
  return loading;
}

/**
 * Starts downloading the canvas if that has not started yet. Call it as early as it is known
 * that a canvas will be shown; `<BoardCanvas>` calls it too.
 */
export function preloadBoardCanvas(): Promise<CanvasComponent> {
  return loadCanvasModule().then((module) => module.default);
}

/**
 * The board thumbnail painter (Phase 18). It is part of the canvas chunk, which is downloaded
 * for it when no board has been opened yet.
 */
export function loadThumbnailPainter(): Promise<CanvasModule["thumbnails"]> {
  return loadCanvasModule().then((module) => module.thumbnails);
}
