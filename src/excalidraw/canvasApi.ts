import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { pickPersistedAppState } from "@/core/appState";
import type { PersistedAppState, StoredElement, StoredFile } from "@/core/model";
import type { SceneElement } from "@/core/sheets";
import type { StyleMode } from "@/core/style";
import { styleAppState } from "@/core/style";
import type { SceneTools } from "./applyElements";
import { mergeScene } from "./applyElements";
import type { CanvasFile } from "./files";
import { canvasFileToStoredFile } from "./files";
import type { MeasuredText, TextMeasurer } from "./textMeasurer";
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
  /**
   * Calls `listener` at each pointer-down on the canvas. Returns a function that stops
   * listening.
   */
  onPointerDown(listener: () => void): () => void;
  /**
   * Calls `listener` when the view is scrolled or zoomed. It fires for every frame of a pan, so
   * the listener must do next to nothing. Returns a function that stops listening.
   */
  onScrollChange(listener: () => void): () => void;
  /**
   * Whether the user is in the middle of something: dragging, resizing, rotating, drawing a
   * shape, or typing text or a frame's name. The scene must not be changed from outside then.
   */
  isBusy(): boolean;
  /** The ids of the selected elements. */
  getSelectedElementIds(): string[];
  /**
   * Makes the canvas show `wanted`, the scene without deleted elements. Elements that are the
   * same objects as on the canvas, or equal to them, are left alone; changed ones get a new
   * version; missing ones are deleted; new ones are completed and put on top.
   *
   * `undoable` says whose change it is: the user's own action, which undo takes back in one
   * step, or the app keeping its elements in order, which never enters the undo history
   * (ARCHITECTURE §6.4).
   */
  applyElements(wanted: readonly SceneElement[], options: { readonly undoable: boolean }): void;
  /**
   * Scrolls and zooms so that these elements fill the given share of the view. Ids that are not
   * on the canvas are ignored.
   */
  showElements(ids: readonly string[], fill: number): void;
  /**
   * The size of text in the clean font, as Excalidraw lays it out, for elements the app writes
   * itself. Undefined while the font for these characters is still being fetched;
   * `onTextMeasurable` then says when to ask again.
   */
  measureText(text: string, fontSize: number): MeasuredText | undefined;
  /**
   * Calls `listener` when text that `measureText` could not measure can be measured. Returns a
   * function that stops listening.
   */
  onTextMeasurable(listener: () => void): () => void;
}

/** What the canvas API needs from the Excalidraw runtime to change a scene. */
export interface CanvasTools extends SceneTools {
  /** Excalidraw's `CaptureUpdateAction` values for "one undo step" and "not in the history". */
  readonly capture: { readonly undoable: unknown; readonly never: unknown };
  /** Measures text in the clean font. */
  readonly text: TextMeasurer;
}

const NO_TOOLS: CanvasTools = {
  withChanges: () => {
    throw new Error("The canvas was created without scene tools");
  },
  complete: () => {
    throw new Error("The canvas was created without scene tools");
  },
  capture: { undoable: undefined, never: undefined },
  text: {
    measure: () => {
      throw new Error("The canvas was created without scene tools");
    },
    onReady: () => () => undefined,
  },
};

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
  tools: CanvasTools = NO_TOOLS,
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

    onPointerDown: (listener) => api.onPointerDown(() => listener()),
    onScrollChange: (listener) => api.onScrollChange(() => listener()),

    isBusy() {
      const state = api.getAppState();
      return (
        state.isResizing ||
        state.isRotating ||
        state.selectedElementsAreBeingDragged ||
        state.newElement !== null ||
        state.multiElement !== null ||
        state.selectionElement !== null ||
        state.editingTextElement !== null ||
        state.editingFrame !== null
      );
    },

    getSelectedElementIds() {
      const selected = api.getAppState().selectedElementIds;
      return Object.keys(selected).filter((id) => selected[id]);
    },

    applyElements(wanted, { undoable }) {
      if (isGone()) return;
      const merged = mergeScene(api.getSceneElementsIncludingDeleted(), wanted, tools);
      if (!merged) return;
      type SceneUpdate = Parameters<ExcalidrawImperativeAPI["updateScene"]>[0];
      api.updateScene({
        elements: merged,
        captureUpdate: undoable ? tools.capture.undoable : tools.capture.never,
      } as SceneUpdate);
    },

    measureText: (text, fontSize) => tools.text.measure(text, fontSize),
    onTextMeasurable: (listener) => tools.text.onReady(listener),

    showElements(ids, fill) {
      if (isGone()) return;
      const wanted = new Set(ids);
      const targets = api.getSceneElements().filter((element) => wanted.has(element.id));
      if (targets.length === 0) return;
      api.scrollToContent(targets, {
        fitToViewport: true,
        viewportZoomFactor: fill,
        animate: true,
        duration: 250,
      });
    },
  };
}
