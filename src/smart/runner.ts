import type { Rect, SceneElement } from "@/core/sheets";
import { findSheets, rectOf } from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
import type { ReconcileContext } from "./reconcile";
import { reconcile } from "./reconcile";

/**
 * Runs the reconciler against the live canvas (ARCHITECTURE §6.4).
 *
 * It runs on a settled scene only: after a pointer-up, and after any other change (undo, paste,
 * a keyboard delete) once nothing is being dragged, drawn or typed. Nothing happens on the
 * pointer-move path: a change only sets a timer if none is set, and the scene is first looked
 * at when the timer fires. What the reconciler changes goes onto the canvas outside the undo
 * history, so undo only ever steps through what the user did.
 */
export interface ReconcileRunnerOptions {
  readonly canvas: CanvasApi;
  /**
   * Whether this window may change the board. In a read-only window the scene is still watched
   * and reported, but never changed.
   */
  readonly canWrite: () => boolean;
  /** What the reconciler should know besides the scene. Later phases supply board data here. */
  readonly getContext?: () => Omit<ReconcileContext, "settledSheets">;
  /**
   * Called with the settled scene each time it has changed, after it has been reconciled, and
   * once at the start.
   */
  readonly onSettled?: (elements: readonly SceneElement[]) => void;
}

export interface ReconcileRunner {
  /**
   * Asks for a run although the scene has not changed, because something the reconciler reads
   * from the context has (the board's title, a new revision).
   */
  requestRun(): void;
  /**
   * Notes that the scene now on the canvas is settled and reconciled, as after one of the app's
   * own actions, and reports it at once instead of at the next run.
   */
  noteSettled(): void;
  dispose(): void;
}

/** Changes whenever an element is added, removed, reordered or edited. One cheap pass. */
function sceneKey(elements: readonly { readonly versionNonce: number }[]): string {
  let hash = 5381;
  for (const element of elements) {
    hash = ((hash << 5) + hash + element.versionNonce) >>> 0;
  }
  return `${elements.length}:${hash}`;
}

function sheetRects(elements: readonly SceneElement[]): Map<string, Rect> {
  return new Map(findSheets(elements).map((sheet) => [sheet.element.id, rectOf(sheet.element)]));
}

export function startReconcileRunner(options: ReconcileRunnerOptions): ReconcileRunner {
  const { canvas, canWrite, getContext, onSettled } = options;
  let disposed = false;
  let pointerIsDown = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settledKey: string | undefined;
  let settledSheets: ReadonlyMap<string, Rect> = new Map();

  const settle = (elements: readonly SceneElement[], key: string) => {
    settledKey = key;
    settledSheets = sheetRects(elements);
    onSettled?.(elements);
  };

  const run = () => {
    timer = undefined;
    if (disposed) return;
    // Not now: the user is in the middle of something. The change that ends it asks again.
    if (pointerIsDown || canvas.isBusy()) return;

    const elements = canvas.getElements();
    const key = sceneKey(elements);
    if (key === settledKey) return;

    const result = reconcile<SceneElement>(elements, { ...getContext?.(), settledSheets });
    if (result.changed && canWrite()) {
      canvas.applyElements(result.elements, { undoable: false });
      const applied = canvas.getElements();
      settle(applied, sceneKey(applied));
    } else {
      settle(elements, key);
    }
  };

  const schedule = () => {
    if (disposed || timer !== undefined) return;
    // A task of its own, so that Excalidraw has finished the event that led here: at pointer-up
    // it still reports the drag as going on.
    timer = setTimeout(run, 0);
  };

  const pointerDown = () => {
    pointerIsDown = true;
  };
  const pointerUp = () => {
    pointerIsDown = false;
    schedule();
  };

  const stops = [
    canvas.onChange(schedule),
    canvas.onPointerDown(pointerDown),
    canvas.onPointerUp(pointerUp),
  ];
  // A pointer that is cancelled (a second finger starts a pinch, the tab loses the pointer)
  // never reaches Excalidraw's pointer-up. Without these the runner would wait for ever.
  window.addEventListener("pointerup", pointerUp, true);
  window.addEventListener("pointercancel", pointerUp, true);
  schedule();

  return {
    requestRun() {
      settledKey = undefined;
      schedule();
    },
    noteSettled() {
      if (disposed) return;
      const elements = canvas.getElements();
      settle(elements, sceneKey(elements));
    },
    dispose() {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      for (const stop of stops) stop();
      window.removeEventListener("pointerup", pointerUp, true);
      window.removeEventListener("pointercancel", pointerUp, true);
    },
  };
}
