import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { pickPersistedAppState } from "@/core/appState";
import type { PersistedAppState, StoredElement, StoredFile } from "@/core/model";
import type { StyleMode } from "@/core/style";
import { styleAppState } from "@/core/style";
import type { CanvasFile } from "./files";
import { canvasFileToStoredFile } from "./files";
import type { AppState, BinaryFiles, NonDeletedExcalidrawElement } from "./types";

/** What is on the canvas at one moment, in the form storage keeps it. */
export interface SceneSnapshot {
  /** The elements in z-order, without deleted ones. */
  readonly elements: readonly StoredElement[];
  readonly appState: PersistedAppState;
  /**
   * Changes whenever the elements or the saved part of the app state change. Two snapshots with
   * the same fingerprint need not be saved twice.
   */
  readonly fingerprint: string;
}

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
  /**
   * The scene as storage keeps it, or undefined once the canvas has been taken off the screen
   * (its scene is then gone, and must not be mistaken for an empty drawing).
   */
  snapshotScene(): SceneSnapshot | undefined;
  /**
   * The image data the canvas holds for these file ids, converted for storage. Ids the canvas
   * has no data for (an image still loading, or one that failed) are left out.
   */
  collectFiles(ids: readonly string[]): StoredFile[];
  /** Which of these file ids the canvas has image data for. */
  availableFileIds(ids: readonly string[]): string[];
  /** Sets the style new shapes are drawn in (CAN-2). Existing shapes are not touched. */
  setStyle(mode: StyleMode): void;
}

/** An order-sensitive hash over the elements' change counters. Cheap: one pass, no allocation. */
function hashElements(elements: readonly NonDeletedExcalidrawElement[]): number {
  let hash = 5381;
  for (const element of elements) {
    hash = ((hash << 5) + hash + element.versionNonce) >>> 0;
  }
  return hash;
}

/**
 * Wraps Excalidraw's API. `isGone` reports that the canvas has been taken off the screen; the
 * adapter flips it just before Excalidraw unmounts and destroys its scene.
 */
export function createCanvasApi(
  api: ExcalidrawImperativeAPI,
  isGone: () => boolean = () => false,
): CanvasApi {
  return {
    getElements: () => api.getSceneElements(),
    getAppState: () => api.getAppState(),
    getFiles: () => api.getFiles(),
    onChange: (listener) => api.onChange(() => listener()),
    onPointerUp: (listener) => api.onPointerUp(() => listener()),
    scrollToContent: () => api.scrollToContent(undefined, { fitToContent: true }),

    snapshotScene() {
      if (isGone()) return undefined;
      const elements = api.getSceneElements();
      const appState = pickPersistedAppState(
        api.getAppState() as unknown as Readonly<Record<string, unknown>>,
      );
      return {
        // Excalidraw elements are plain JSON-like objects; storage treats them as opaque records.
        elements: elements as unknown as readonly StoredElement[],
        appState,
        fingerprint: `${elements.length}:${hashElements(elements)}:${JSON.stringify(appState)}`,
      };
    },

    collectFiles(ids) {
      if (isGone()) return [];
      const files = api.getFiles();
      const collected: StoredFile[] = [];
      for (const id of ids) {
        const file = files[id];
        if (file?.dataURL) collected.push(canvasFileToStoredFile(file as CanvasFile));
      }
      return collected;
    },

    availableFileIds(ids) {
      if (isGone()) return [];
      const files = api.getFiles();
      return ids.filter((id) => Boolean(files[id]?.dataURL));
    },

    setStyle(mode) {
      if (isGone()) return;
      // The numbers are Excalidraw's own; its types brand the font family, hence the cast.
      api.updateScene({ appState: styleAppState(mode) as unknown as Pick<AppState, never> });
    },
  };
}
