import { SHEET_VIEW_FILL } from "@/core/limits";
import type {
  FitPlan,
  Point,
  Quad,
  Rect,
  SceneElement,
  SheetChoice,
  SheetInfo,
} from "@/core/sheets";
import {
  boundsOfElements,
  DEFAULT_SHEET_CHOICE,
  elementQuad,
  elementsToFit,
  findSheets,
  fitSheet,
  isContent,
  isTextTooSmall,
  listSheets,
  paperFamily,
  paperSize,
  parseSheetChoice,
  placeSheetRect,
  rectOf,
  smallestPrintedTextPt,
} from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
import type { ReconcileRunner } from "@/smart";
import { addSheet, changeSheetPaper, moveSheet, removeSheet, startReconcileRunner } from "@/smart";

/**
 * Sheets on one open board (SHT-1 … SHT-6): the reconciler is kept running, the sheet facts are
 * kept up to date for the list and the overlay, and the user's sheet actions are carried out.
 * The React components in this folder only show what this holds and call its methods.
 */

/** What the overlay draws: the dimmed shapes, and the sheets cut out of them. */
export interface DimModel {
  readonly sheets: readonly Rect[];
  /** The box of every element that crosses a sheet's edge, a little wider than the element. */
  readonly crossing: readonly Quad[];
}

/** What "Fit a sheet around my content" found (SHT-5). */
export type FitProposal =
  | {
      readonly kind: "plan";
      readonly plan: FitPlan;
      /** What the sheet is fitted around. */
      readonly from: "selection" | "unsheeted";
      /** The size the smallest text would print at, or null without text. */
      readonly smallestTextPt: number | null;
      readonly textTooSmall: boolean;
    }
  | { readonly kind: "nothing"; readonly reason: "empty" | "all-on-sheets" };

export type SheetsDialog =
  | { readonly kind: "place" }
  | { readonly kind: "change"; readonly sheetId: string }
  | { readonly kind: "small-text"; readonly proposal: FitProposal & { kind: "plan" } };

export interface SheetsState {
  /** The sheets in list order, with what prints on each. */
  readonly sheets: readonly SheetInfo[];
  readonly dim: DimModel;
  /** True while something is dragged or resized. The overlay shows nothing meanwhile. */
  readonly moving: boolean;
  readonly panelOpen: boolean;
  readonly dialog: SheetsDialog | undefined;
  /** The paper offered for the next sheet (SHT-2). */
  readonly choice: SheetChoice;
}

/** Where the last paper choice is kept between sessions. */
export interface SheetChoiceStore {
  load(): Promise<unknown>;
  save(choice: SheetChoice): Promise<void>;
}

export interface SheetsControllerOptions {
  readonly canvas: CanvasApi;
  /** Whether this window may change the board. */
  readonly canWrite: () => boolean;
  /** Makes the id of a new sheet. */
  readonly newId?: () => string;
}

export interface SheetsController {
  subscribe(listener: () => void): () => void;
  getState(): SheetsState;
  /** Connects the place where the last paper choice is remembered, once storage is open. */
  rememberChoiceIn(store: SheetChoiceStore): void;

  togglePanel(): void;
  closePanel(): void;
  /** Opens the paper chooser for a new sheet. */
  startPlacing(): void;
  /** Opens the paper chooser for an existing sheet. */
  startChanging(sheetId: string): void;
  closeDialog(): void;

  /** Places a sheet of this paper in the middle of the view and remembers the choice. */
  place(choice: SheetChoice): void;
  changePaper(sheetId: string, choice: SheetChoice): void;
  move(sheetId: string, by: -1 | 1): void;
  remove(sheetId: string): void;
  /** Brings a sheet into view. */
  jumpTo(sheetId: string): void;
  /**
   * "Fit a sheet around my content": works out the sheet, places it, and returns what it found.
   * When text would print too small nothing is placed yet; the small-text dialog is opened
   * instead, and `placeFit` places the sheet if the user goes on.
   */
  fit(): FitProposal;
  placeFit(plan: FitPlan): void;

  dispose(): void;
}

/** How far around a crossing element the dimming reaches, in scene units: about a thick stroke. */
const DIM_PAD = 4;

const NO_SHEETS: readonly SheetInfo[] = [];
const NO_DIM: DimModel = { sheets: [], crossing: [] };

function dimModel(elements: readonly SceneElement[], sheets: readonly SheetInfo[]): DimModel {
  const crossingIds = new Set(sheets.flatMap((sheet) => sheet.crossingIds));
  if (crossingIds.size === 0) return NO_DIM;
  return {
    sheets: sheets.map((sheet) => sheet.rect),
    crossing: elements
      .filter((element) => crossingIds.has(element.id))
      .map((element) => elementQuad(element, DIM_PAD)),
  };
}

export function createSheetsController(options: SheetsControllerOptions): SheetsController {
  const { canvas, canWrite } = options;
  const newId = options.newId ?? (() => crypto.randomUUID());
  const listeners = new Set<() => void>();
  let choiceStore: SheetChoiceStore | undefined;
  let choiceWasMade = false;
  let disposed = false;
  let sheetsKey = "[]";
  let state: SheetsState = {
    sheets: NO_SHEETS,
    dim: NO_DIM,
    moving: false,
    panelOpen: false,
    dialog: undefined,
    choice: DEFAULT_SHEET_CHOICE,
  };

  const update = (changes: Partial<SheetsState>) => {
    state = { ...state, ...changes };
    for (const listener of [...listeners]) listener();
  };

  const onSettled = (elements: readonly SceneElement[]) => {
    const sheets = listSheets(elements);
    // The list keeps its identity while it says the same, so that what shows it need not redraw
    // after every stroke.
    const key = JSON.stringify(sheets);
    const same = key === sheetsKey;
    sheetsKey = key;
    update({
      sheets: same ? state.sheets : sheets,
      dim: dimModel(elements, sheets),
      moving: false,
    });
  };

  const runner: ReconcileRunner = startReconcileRunner({ canvas, canWrite, onSettled });

  // While something is dragged the dimming would stay behind at the old place, so it is taken
  // away for the duration. This runs on every change the canvas reports and is three reads.
  const stopWatching = canvas.onChange(() => {
    const appState = canvas.getAppState();
    const moving =
      appState.selectedElementsAreBeingDragged || appState.isResizing || appState.isRotating;
    if (moving !== state.moving) update({ moving });
  });

  /** Carries out one of the user's sheet actions as a single undo step. */
  const act = (change: (elements: readonly SceneElement[]) => readonly SceneElement[]): boolean => {
    if (disposed || !canWrite()) return false;
    const elements = canvas.getElements();
    const next = change(elements);
    if (next === elements) return false;
    canvas.applyElements(next, { undoable: true });
    // The result is already reconciled: the list and the overlay follow at once.
    runner.noteSettled();
    return true;
  };

  const viewCentre = (): Point => {
    const view = canvas.getAppState();
    const zoom = view.zoom.value;
    return [view.width / 2 / zoom - view.scrollX, view.height / 2 / zoom - view.scrollY];
  };

  const addAndShow = (choice: SheetChoice, rect: Rect) => {
    const id = newId();
    // The new sheet is not selected: a selection would open Excalidraw's properties panel over
    // the drawing, and the sheet is in full view anyway.
    if (act((elements) => addSheet(elements, { id, ...choice, rect }))) {
      canvas.showElements([id], SHEET_VIEW_FILL);
    }
  };

  const controller: SheetsController = {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getState: () => state,

    rememberChoiceIn(store) {
      choiceStore = store;
      store.load().then(
        (stored) => {
          const remembered = parseSheetChoice(stored);
          // A sheet placed while the answer was on its way is the later choice.
          if (remembered && !choiceWasMade && !disposed) update({ choice: remembered });
        },
        (error: unknown) => console.error("The last sheet size could not be read", error),
      );
    },

    togglePanel: () => update({ panelOpen: !state.panelOpen }),
    closePanel: () => update({ panelOpen: false }),
    startPlacing: () => update({ dialog: { kind: "place" } }),
    startChanging: (sheetId) => update({ dialog: { kind: "change", sheetId } }),
    closeDialog: () => update({ dialog: undefined }),

    place(choice) {
      choiceWasMade = true;
      update({ dialog: undefined, choice });
      choiceStore?.save(choice).catch((error: unknown) => {
        console.error("The sheet size could not be remembered", error);
      });
      const existing = findSheets(canvas.getElements()).map((sheet) => rectOf(sheet.element));
      const paper = paperSize(choice.size, choice.orientation);
      addAndShow(choice, placeSheetRect(viewCentre(), paper, existing));
    },

    changePaper(sheetId, choice) {
      update({ dialog: undefined });
      act((elements) => changeSheetPaper(elements, sheetId, choice.size, choice.orientation));
    },

    move(sheetId, by) {
      act((elements) => moveSheet(elements, sheetId, by));
    },

    remove(sheetId) {
      act((elements) => removeSheet(elements, sheetId));
    },

    jumpTo(sheetId) {
      canvas.showElements([sheetId], SHEET_VIEW_FILL);
    },

    fit() {
      const elements: readonly SceneElement[] = canvas.getElements();
      const chosen = elementsToFit(elements, canvas.getSelectedElementIds());
      const bounds = boundsOfElements(chosen.elements);
      if (!bounds) {
        return { kind: "nothing", reason: elements.some(isContent) ? "all-on-sheets" : "empty" };
      }
      const plan = fitSheet(bounds, paperFamily(state.choice.size));
      const smallestTextPt = smallestPrintedTextPt(chosen.elements, plan.scale);
      const proposal: FitProposal & { kind: "plan" } = {
        kind: "plan",
        plan,
        from: chosen.from,
        smallestTextPt,
        textTooSmall: isTextTooSmall(smallestTextPt),
      };
      if (proposal.textTooSmall) update({ dialog: { kind: "small-text", proposal } });
      else controller.placeFit(plan);
      return proposal;
    },

    placeFit(plan) {
      update({ dialog: undefined });
      addAndShow({ size: plan.size, orientation: plan.orientation }, plan.rect);
    },

    dispose() {
      disposed = true;
      stopWatching();
      runner.dispose();
      listeners.clear();
    },
  };
  return controller;
}
