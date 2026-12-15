import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { pickPersistedAppState } from "@/core/appState";
import { copyForPlacing } from "@/core/library";
import { DOCK_MIN_CANVAS_WIDTH_PX, EDIT_TEXT_RETRIES, EDIT_TEXT_RETRY_MS } from "@/core/limits";
import type { PersistedAppState, StoredElement, StoredFile } from "@/core/model";
import type { StyledElement } from "@/core/restyle";
import { restyleSelection } from "@/core/restyle";
import type { Point, SceneElement } from "@/core/sheets";
import type { StyleMode } from "@/core/style";
import { styleAppState } from "@/core/style";
import type { PrintTools } from "@/pdf";
import type { SceneTools } from "./applyElements";
import { mergeScene } from "./applyElements";
import type { DockMode, DockTab } from "./dock";
import { DOCK_SIDEBAR, dockMode, dockTabOf, sidebarTab } from "./dock";
import type { DrawingInput, DrawingSource } from "./drawingInput";
import { watchDrawingInput } from "./drawingInput";
import type { CanvasFile } from "./files";
import { canvasFileToStoredFile } from "./files";
import type { CanvasLibraryItem, LibraryHub } from "./library";
import { createLibraryHub } from "./library";
import { afterPointerRelease, primaryPointerHeld, install as watchPointer } from "./pointerHeld";
import type { PrintRuntime } from "./printTools";
import { createPrintTools } from "./printTools";
import type { MeasuredText, TextMeasurer } from "./textMeasurer";
import type {
  AppState,
  BinaryFiles,
  ExcalidrawElement,
  NonDeletedExcalidrawElement,
} from "./types";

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
  /**
   * Changes whenever the elements change, and not with the view: what a PDF or a frozen board
   * shows. Issuing compares it (D-086): moving the view while the preview is open is no change.
   */
  readonly contentFingerprint: string;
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
  /**
   * Gives the canvas the data of pictures that elements are about to show (PDF page insert,
   * IN-1). The autosave stores them with the first draft that uses them.
   */
  addFiles(files: readonly NewCanvasFile[]): void;
  /**
   * Sets the style new shapes are drawn in (CAN-2), and gives it to the selected shapes and
   * their text, as one undo step (D-112). Shapes that are not selected are not touched.
   */
  setStyle(mode: StyleMode): void;
  /**
   * Calls `listener` at each pointer-down on the canvas that Excalidraw takes as the start of
   * something (not a pan, not a second finger), with where it was and which tool was active.
   * Returns a function that stops listening.
   */
  onPointerDown(listener: (pointer: CanvasPointerDown) => void): () => void;
  /**
   * The tool that is active: one of Excalidraw's by name, or `custom:<name>` for one of the
   * app's own. `locked` says whether the tool stays on after it has been used once.
   */
  getActiveTool(): ActiveTool;
  /**
   * Makes one of the app's own tools active, or goes back to selecting. While an app tool is
   * active Excalidraw draws nothing itself; the app follows the pointer (ARCHITECTURE §6.5).
   */
  setActiveTool(tool: { readonly custom: string } | "selection"): void;
  /**
   * Opens a text element, or the label of an arrow or a shape, for typing, as a double-click
   * would. What the user types then joins the step that made the element, if it was applied
   * with `undoable: "with-next"`.
   */
  editText(elementId: string): void;
  /** Turns the grid and snapping to objects on or off (ANN-2). */
  setDrawingAids(aids: Partial<DrawingAids>): void;
  /**
   * The key point the end of a line or an arrow being drawn has caught on, with Snap on
   * (ANN-2, D-110), for a mark on the screen. Undefined when it has caught on none.
   */
  drawingMark(): Point | undefined;
  /** Calls `listener` when `drawingMark` changes. Returns a function that stops listening. */
  onDrawingMark(listener: () => void): () => void;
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
   * (ARCHITECTURE §6.4). `"with-next"` is the user's own action that the next step in the undo
   * history takes in, such as an annotation whose label is about to be typed: one undo then
   * takes back both. Until then, nothing may be applied with `undoable: false`, which would let
   * the change slip out of the history.
   */
  applyElements(
    wanted: readonly SceneElement[],
    options: { readonly undoable: boolean | "with-next" },
  ): void;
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
  /**
   * A picture of what these elements show inside a sheet's frame, as it prints: in the light
   * theme on white, whatever the screen shows (CAN-3), and cut off at the frame (SHT-6). The
   * elements need not be the ones on the canvas; their images are taken from the canvas.
   */
  renderSheetImage(request: SheetPicture): Promise<SheetPictureResult>;
  /** Selects these elements, and nothing else. Ids that are not on the canvas are ignored. */
  selectElements(ids: readonly string[]): void;
  /**
   * Everything the PDF engine asks the canvas for (ARCHITECTURE §8.1): pictures and vector
   * drawings of elements as they print, the canvas's fonts, and the pictures on the board.
   */
  printTools(): PrintTools;
  /**
   * Gives the canvas the library (ARCHITECTURE §10.5): the text of a standard `.excalidrawlib`
   * file, which Excalidraw reads with its own `loadLibraryFromBlob`. Resolves to the items as
   * Excalidraw restored them, which is what the library panel previews and places.
   */
  setLibrary(fileText: string): Promise<CanvasLibraryItem[]>;
  /**
   * Calls `listener` with items that Excalidraw put into its library by itself: its own "Add to
   * library", or a library file dropped on the canvas. Items it had before anyone listened
   * arrive at once. Returns a function that stops listening.
   */
  onLibraryAdded(listener: (items: CanvasLibraryItem[]) => void): () => void;
  /**
   * Places a copy of a library item's shapes in the middle of the view, as one undo step, and
   * selects it. Every element gets a new id. Returns the ids of the copies.
   */
  placeElements(elements: readonly StoredElement[]): string[];
  /** A picture of shapes for the library panel, as SVG markup, in the screen's theme. */
  previewElements(elements: readonly StoredElement[]): Promise<string>;
  /** Opens the library in the dock. */
  openLibrary(): void;
  /**
   * Opens the dock on a tab (UI-11), or shows that tab if the dock is open. While a pointer is
   * down on the canvas it waits for it to go up, so the drawing never moves under the pointer.
   */
  openDock(tab: DockTab): void;
  /** Closes the dock. */
  closeDock(): void;
  /** The tab the dock shows, or null while it is closed. */
  dockTab(): DockTab | null;
  /** How the dock is shown now: closed, over the canvas, or beside it. */
  dockMode(): DockMode;
  /**
   * Opens Excalidraw's own help, its keyboard shortcuts and links, as the ? key does. Triya
   * Board's help is a page of its own (HELP-2); this one stays for reference.
   */
  openShortcuts(): void;
}

/** What the canvas API knows of the dock beyond Excalidraw's own state. */
export interface DockFacts {
  /** Whether the dock is pinned open (Excalidraw's `docked`). */
  readonly pinned: () => boolean;
}

const UNPINNED: DockFacts = { pinned: () => false };

/** A pointer that went down on the canvas. */
export interface CanvasPointerDown {
  /** As `getActiveTool().type` gives it. */
  readonly tool: string;
  readonly pointerId: number;
  /** "mouse", "pen" or "touch". */
  readonly pointerType: string;
  /** Where, in the browser window's pixels. */
  readonly clientX: number;
  readonly clientY: number;
}

export interface ActiveTool {
  /** Excalidraw's name for one of its tools, or `custom:<name>` for one of the app's own. */
  readonly type: string;
  readonly locked: boolean;
}

/** The grid and snapping to objects (ANN-2). */
export interface DrawingAids {
  readonly grid: boolean;
  readonly snap: boolean;
}

/** A picture handed to the canvas. Its id is the SHA-256 of its bytes (ARCHITECTURE §5.2). */
export interface NewCanvasFile {
  readonly id: string;
  /** A `data:` URL of the picture's bytes (PNG or JPEG from a PDF page; any picture from the library). */
  readonly dataURL: string;
  readonly mimeType: string;
}

/** What `renderSheetImage` is asked for. */
export interface SheetPicture {
  /** What to draw, in drawing order. */
  readonly elements: readonly SceneElement[];
  /** The sheet's frame. The picture shows exactly its rectangle. */
  readonly frame: SceneElement;
  /** The size of the picture in pixels. */
  readonly width: number;
  readonly height: number;
  /** JPEG quality, 0 to 1. */
  readonly quality: number;
  /** The kind of picture. JPEG unless said otherwise. */
  readonly format?: "jpeg" | "png";
  /**
   * False leaves out the white paper, so the picture is see-through where nothing is drawn.
   * Only a PNG can be.
   */
  readonly background?: boolean;
}

export interface SheetPictureResult {
  /** JPEG or PNG bytes, as asked for. */
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/** What the canvas API needs from the Excalidraw runtime to change a scene. */
export interface CanvasTools extends SceneTools {
  /**
   * Excalidraw's `CaptureUpdateAction` values for "one undo step", "not in the history" and
   * "with the next step".
   */
  readonly capture: {
    readonly undoable: unknown;
    readonly never: unknown;
    readonly later?: unknown;
  };
  /** Measures text in the clean font. */
  readonly text: TextMeasurer;
  /** Draws elements inside a frame onto a new canvas of the asked size, light on white. */
  readonly drawSheet: (request: SheetPicture, files: BinaryFiles) => Promise<HTMLCanvasElement>;
  /** What the print tools are made of. */
  readonly print: PrintRuntime;
  /** A picture of shapes as SVG markup, light or dark, its pictures taken from `files`. */
  readonly previewSvg?: (
    elements: readonly StoredElement[],
    files: BinaryFiles,
    dark: boolean,
  ) => Promise<string>;
  /** Gives text another font (D-112). Without it, a style change leaves text alone. */
  readonly restyleText?: TextRestyler;
}

/** Lays text out again in another font, as Excalidraw's own font picker does. */
export interface TextRestyler {
  /** Resolves when the font has the pieces for these characters, so that they can be measured. */
  load(fontFamily: number, fontSize: number, text: string): Promise<void>;
  /**
   * The new fields of a text element in the font, and of its container when the text no longer
   * fits it. Undefined when it cannot be laid out.
   */
  refit(
    text: ExcalidrawElement,
    container: ExcalidrawElement | undefined,
    fontFamily: number,
  ):
    | {
        readonly text: Readonly<Record<string, unknown>>;
        readonly container?: Readonly<Record<string, unknown>>;
      }
    | undefined;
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
  drawSheet: () => {
    throw new Error("The canvas was created without scene tools");
  },
  print: {
    exportSvg: () => {
      throw new Error("The canvas was created without scene tools");
    },
    sampleText: () => {
      throw new Error("The canvas was created without scene tools");
    },
    fonts: { forEach: () => undefined, load: () => Promise.resolve() },
    measure: () => 0,
    read: () => Promise.reject(new Error("The canvas was created without scene tools")),
    origin: "",
  },
};

/** The name `getActiveTool` gives a tool. */
function toolName(tool: { readonly type: string; readonly customType?: string | null }): string {
  return tool.type === "custom" ? `custom:${tool.customType ?? ""}` : tool.type;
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
  tools: CanvasTools = NO_TOOLS,
  library: LibraryHub = createLibraryHub(),
  dock: DockFacts = UNPINNED,
): CanvasApi {
  watchPointer();
  let print: PrintTools | undefined;
  // Shift and Snap for Excalidraw's line and arrow tools (D-110, D-111). Not in unit tests,
  // which have no window.
  const drawing: DrawingInput | undefined =
    typeof window === "undefined"
      ? undefined
      : watchDrawingInput(api as unknown as DrawingSource, isGone);

  /** Gives the selection the style's sloppiness, corners and font, as one undo step (D-112). */
  const restyle = async (mode: StyleMode) => {
    const selected = new Set(canvas.getSelectedElementIds());
    if (selected.size === 0) return;
    const asStyled = (elements: readonly ExcalidrawElement[]) =>
      elements as unknown as readonly StyledElement[];
    const plan = restyleSelection(asStyled(api.getSceneElements()), selected, mode);
    const restyler = tools.restyleText;
    const texts = restyler ? plan.texts : [];
    if (plan.shapes.size === 0 && texts.length === 0) return;
    if (restyler && texts.length > 0) {
      // Text is measured in its new font, so the font's pieces for its characters come first.
      const byId = new Map(api.getSceneElements().map((element) => [element.id, element]));
      await Promise.all(
        texts.map((id) => {
          const text = byId.get(id);
          if (text?.type !== "text") return undefined;
          return restyler.load(plan.fontFamily, text.fontSize, text.originalText).catch(() => {
            // Measured in what the browser has; Excalidraw redraws once the font arrives.
          });
        }),
      );
    }
    if (isGone()) return;
    const elements = api.getSceneElements();
    const byId = new Map(elements.map((element) => [element.id, element]));
    const changes = new Map<string, Record<string, unknown>>();
    const change = (id: string, fields: Readonly<Record<string, unknown>>) =>
      changes.set(id, { ...changes.get(id), ...fields });
    for (const [id, fields] of plan.shapes) change(id, fields);
    for (const id of texts) {
      const text = byId.get(id);
      if (text?.type !== "text") continue;
      const container = text.containerId ? byId.get(text.containerId) : undefined;
      const fitted = restyler?.refit(text, container, plan.fontFamily);
      if (!fitted) continue;
      change(id, fitted.text);
      if (container && fitted.container) change(container.id, fitted.container);
    }
    if (changes.size === 0) return;
    const wanted = elements.map((element) => {
      const fields = changes.get(element.id);
      return fields ? { ...element, ...fields } : element;
    });
    canvas.applyElements(wanted as unknown as readonly SceneElement[], { undoable: true });
  };

  const canvas: CanvasApi = {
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
        contentFingerprint: `${elements.length}:${hashElements(elements)}`,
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

    addFiles(files) {
      if (isGone() || files.length === 0) return;
      const now = Date.now();
      type Added = Parameters<ExcalidrawImperativeAPI["addFiles"]>[0];
      api.addFiles(
        files.map((file) => ({ ...file, created: now, lastRetrieved: now })) as unknown as Added,
      );
    },

    setStyle(mode) {
      if (isGone()) return;
      // The numbers are Excalidraw's own; its types brand the font family, hence the cast.
      api.updateScene({ appState: styleAppState(mode) as unknown as Pick<AppState, never> });
      void restyle(mode).catch((error: unknown) => {
        console.error("The selection could not be given the style", error);
      });
    },

    onPointerDown: (listener) =>
      api.onPointerDown((tool, _state, event) => {
        listener({
          tool: toolName(tool),
          pointerId: event.pointerId,
          pointerType: event.pointerType,
          clientX: event.clientX,
          clientY: event.clientY,
        });
      }),

    getActiveTool() {
      const tool = api.getAppState().activeTool;
      return { type: toolName(tool), locked: tool.locked };
    },

    setActiveTool(tool) {
      if (isGone()) return;
      api.setActiveTool(
        tool === "selection" ? { type: "selection" } : { type: "custom", customType: tool.custom },
      );
    },

    editText(elementId) {
      if (isGone()) return;
      const element = api.getSceneElements().find((candidate) => candidate.id === elementId);
      if (!element) return;
      api.updateScene({
        appState: { selectedElementIds: { [elementId]: true } } as unknown as Pick<AppState, never>,
      });
      // Excalidraw has no call that opens text for typing. Enter on a selected text, or on a
      // selected arrow or shape with a label, does: its own keyboard handler takes it once the
      // selection has been drawn. On a busy iPad that Enter has been seen to come too early and
      // do nothing, so it is sent again after a pause, a few times at most, until the text has
      // opened once (and may have been closed again by the user since) or the user has selected
      // something else. On a slow start the selection has also been seen to be cleared for a
      // moment (Excalidraw finishing the stroke's pointer-up after this call): with nothing
      // selected, the element is selected again and Enter waits for the next try.
      let opened = false;
      const stopWatching = api.onChange((_elements, state) => {
        if (state.editingTextElement) opened = true;
      });
      const press = (retriesLeft: number) => {
        const state = isGone() ? undefined : api.getAppState();
        if (!state || opened || state.editingTextElement) {
          stopWatching();
          return;
        }
        if (!state.selectedElementIds[elementId]) {
          const nothingSelected = Object.keys(state.selectedElementIds).length === 0;
          const stillThere = api.getSceneElements().some((candidate) => candidate.id === elementId);
          if (!nothingSelected || !stillThere || retriesLeft <= 0) {
            stopWatching();
            return;
          }
          api.updateScene({
            appState: { selectedElementIds: { [elementId]: true } } as unknown as Pick<
              AppState,
              never
            >,
          });
          setTimeout(() => press(retriesLeft - 1), EDIT_TEXT_RETRY_MS);
          return;
        }
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        if (retriesLeft > 0) setTimeout(() => press(retriesLeft - 1), EDIT_TEXT_RETRY_MS);
        else stopWatching();
      };
      requestAnimationFrame(() => press(EDIT_TEXT_RETRIES));
    },

    setDrawingAids(aids) {
      if (isGone()) return;
      const appState: Record<string, boolean> = {};
      if (aids.grid !== undefined) appState.gridModeEnabled = aids.grid;
      if (aids.snap !== undefined) appState.objectsSnapModeEnabled = aids.snap;
      api.updateScene({ appState: appState as unknown as Pick<AppState, never> });
    },
    drawingMark: () => drawing?.caught(),
    onDrawingMark: (listener) => drawing?.onCaught(listener) ?? (() => undefined),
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
        captureUpdate:
          undoable === "with-next"
            ? tools.capture.later
            : undoable
              ? tools.capture.undoable
              : tools.capture.never,
      } as SceneUpdate);
    },

    measureText: (text, fontSize) => tools.text.measure(text, fontSize),
    onTextMeasurable: (listener) => tools.text.onReady(listener),

    async renderSheetImage(request) {
      if (isGone()) throw new Error("The canvas has left the screen");
      const drawn = await tools.drawSheet(request, api.getFiles());
      const blob = await new Promise<Blob | null>((resolve) => {
        drawn.toBlob(
          resolve,
          request.format === "png" ? "image/png" : "image/jpeg",
          request.quality,
        );
      });
      const { width, height } = drawn;
      // The picture is tens of megabytes of pixels; give them back at once.
      drawn.width = 0;
      drawn.height = 0;
      if (!blob) throw new Error("The sheet could not be drawn as a picture");
      return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height };
    },

    printTools() {
      print ??= createPrintTools(tools.print, {
        renderSheetImage: (request) => canvas.renderSheetImage(request),
        file(fileId) {
          const file = isGone() ? undefined : api.getFiles()[fileId];
          return file?.dataURL ? { mimeType: file.mimeType, dataURL: file.dataURL } : undefined;
        },
      });
      return print;
    },

    selectElements(ids) {
      if (isGone()) return;
      const onCanvas = new Set(api.getSceneElements().map((element) => element.id));
      const selectedElementIds = Object.fromEntries(
        ids.filter((id) => onCanvas.has(id)).map((id) => [id, true as const]),
      );
      api.updateScene({ appState: { selectedElementIds } as unknown as Pick<AppState, never> });
    },

    setLibrary(fileText) {
      if (isGone()) return Promise.resolve([]);
      // A Blob makes Excalidraw read it as a file, with `loadLibraryFromBlob` (LIB-1).
      const file = new Blob([fileText], { type: "application/json" });
      // Excalidraw runs library updates one after another. What its library holds when this one
      // runs is shown to the hub first: an earlier update may be a library file dropped on the
      // canvas, whose items this one replaces before Excalidraw reports them.
      return library.loading(() =>
        api.updateLibrary({
          libraryItems: (current) => {
            library.changed(current);
            return file;
          },
          merge: false,
        }),
      );
    },

    onLibraryAdded: (listener) => library.onAdded(listener),

    placeElements(elements) {
      if (isGone()) return [];
      const state = api.getAppState();
      const zoom = state.zoom.value;
      const centre = {
        x: state.width / 2 / zoom - state.scrollX,
        y: state.height / 2 / zoom - state.scrollY,
      };
      const copies = copyForPlacing(elements, centre, () => crypto.randomUUID());
      canvas.applyElements(
        // Excalidraw completes the copies as it does any new element (`applyElements`).
        [
          ...(api.getSceneElements() as unknown as SceneElement[]),
          ...(copies as unknown as SceneElement[]),
        ],
        { undoable: true },
      );
      const ids = copies.map((copy) => copy.id);
      canvas.selectElements(ids);
      return ids;
    },

    previewElements(elements) {
      if (!tools.previewSvg || isGone()) return Promise.resolve("");
      return tools.previewSvg(elements, api.getFiles(), api.getAppState().theme === "dark");
    },

    openLibrary() {
      canvas.openDock("library");
    },

    openDock(tab) {
      if (isGone()) return;
      const open = () => {
        if (isGone()) return;
        api.updateScene({
          appState: {
            openSidebar: { name: DOCK_SIDEBAR, tab: sidebarTab(tab) },
          } as unknown as Pick<AppState, never>,
        });
      };
      // Docking narrows the canvas: never while a pointer is down on it. Excalidraw leaves
      // `cursorButton` at "down" after a right click (its context menu takes the pointer up), so
      // the button actually held decides, as the window saw it.
      if (api.getAppState().cursorButton !== "down" || !primaryPointerHeld()) {
        open();
        return;
      }
      afterPointerRelease(open);
    },

    closeDock() {
      if (isGone() || api.getAppState().openSidebar?.name !== DOCK_SIDEBAR) return;
      api.updateScene({ appState: { openSidebar: null } as unknown as Pick<AppState, never> });
    },

    dockTab() {
      const open = api.getAppState().openSidebar;
      return open?.name === DOCK_SIDEBAR ? (dockTabOf(open.tab) ?? null) : null;
    },

    openShortcuts() {
      if (isGone()) return;
      api.updateScene({ appState: { openDialog: { name: "help" } } });
    },

    dockMode() {
      const appState = api.getAppState();
      return dockMode(
        appState.openSidebar,
        dock.pinned(),
        appState.width,
        DOCK_MIN_CANVAS_WIDTH_PX,
      );
    },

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
  return canvas;
}
