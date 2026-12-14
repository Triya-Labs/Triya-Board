import {
  SHEET_FIT_MARGIN_MM,
  SHEET_FIT_STRIP_GAP_MM,
  SHEET_VIEW_FILL,
  STRIP_TEXT_WAIT_MS,
} from "@/core/limits";
import type { StripVariant } from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import type {
  FitPlan,
  Point,
  Quad,
  Rect,
  SceneElement,
  SheetChoice,
  SheetInfo,
  Size,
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
  ptToUnits,
  rectOf,
  smallestPrintedTextPt,
} from "@/core/sheets";
import {
  DEFAULT_STRIP_VARIANT,
  effectiveStripVariant,
  normaliseAuthor,
  stripDate,
} from "@/core/strip";
import type { CanvasApi } from "@/excalidraw";
import type {
  NewPdfSheet,
  ReconcileContext,
  ReconcileRunner,
  StripContext,
  StripRevision,
} from "@/smart";
import {
  addPdfSheets,
  addSheet,
  changeSheetPaper,
  moveSheet,
  NO_REVISION,
  reconcile,
  removeSheet,
  startReconcileRunner,
  stripRoomMm,
} from "@/smart";

/**
 * Sheets on one open board (SHT-1 … SHT-6) and their title strips (TTL-1 … TTL-3): the
 * reconciler is kept running and told what the strips should say, the sheet facts are kept up
 * to date for the list and the overlay, and the user's sheet actions are carried out. The React
 * components in this folder only show what this holds and call its methods.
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
  | { readonly kind: "small-text"; readonly proposal: FitProposal & { kind: "plan" } }
  /**
   * Asks for the author's name (TTL-3). `first` is the one time the app asks by itself; closing
   * that dialog in any way counts as an answer.
   */
  | { readonly kind: "author"; readonly first: boolean };

/** What the sheet list shows about the board's title strip (TTL-1, TTL-3). */
export interface StripState {
  /** False until the board's and its project's data have been read. */
  readonly ready: boolean;
  /** The variant in force: the board's own choice, or its project's default. */
  readonly variant: StripVariant;
  /** The board's own choice, or null while it follows its project. */
  readonly ownVariant: StripVariant | null;
  readonly projectDefault: StripVariant;
  /**
   * The author's name. Null: none was given. Undefined: the question has not been asked on this
   * device yet.
   */
  readonly author: string | null | undefined;
}

/** What a title strip takes from the board's record. */
export interface StripBoard {
  readonly projectId: string;
  readonly title: string;
  readonly number: string | null;
  readonly stripVariant: StripVariant | null;
}

/** Where the strip's data comes from and where the choices made here are kept. */
export interface StripStore {
  /** The board's project, or undefined when it cannot be found. */
  loadProject(
    projectId: string,
  ): Promise<
    { readonly name: string; readonly defaultStripVariant: StripVariant | undefined } | undefined
  >;
  /** The stored author name: a name, null for "none", undefined for "never asked". */
  loadAuthor(): Promise<string | null | undefined>;
  saveAuthor(name: string | null): Promise<void>;
  /** Stores the board's own strip variant; null makes it follow its project again. */
  saveVariant(variant: StripVariant | null): Promise<void>;
  /**
   * The board's issued revisions, oldest first, for the strip's revision and date fields and
   * the revision table. Left out, the board counts as never issued.
   */
  loadRevisions?(): Promise<readonly StripRevision[]>;
}

export interface SheetsState {
  /** The sheets in list order, with what prints on each. */
  readonly sheets: readonly SheetInfo[];
  readonly dim: DimModel;
  /** True while something is dragged or resized. The overlay shows nothing meanwhile. */
  readonly moving: boolean;
  /** True while the board has nothing on it but sheets and their strips: nothing to fit. */
  readonly blank: boolean;
  readonly dialog: SheetsDialog | undefined;
  /** The paper offered for the next sheet (SHT-2). */
  readonly choice: SheetChoice;
  readonly strip: StripState;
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
  /** Today's date as the strip shows it. Replaceable for tests. */
  readonly today?: () => string;
}

export interface SheetsController {
  subscribe(listener: () => void): () => void;
  getState(): SheetsState;
  /** Connects the place where the last paper choice is remembered, once storage is open. */
  rememberChoiceIn(store: SheetChoiceStore): void;
  /**
   * Tells the controller which board this is, once storage is open and again whenever the
   * board's record changes. The title strips follow.
   */
  showBoard(board: StripBoard, store: StripStore): void;
  /** Chooses the board's title strip; null makes it follow its project's default (TTL-1). */
  setStripVariant(variant: StripVariant | null): void;
  /** Opens the dialog that changes the author's name. */
  editAuthor(): void;
  /** Takes the answer of the author dialog. A blank name or null means "no author" (TTL-3). */
  saveAuthor(name: string | null): void;
  /**
   * Tells the controller the board's issued revisions, oldest first, when they have changed: one
   * was issued, withdrawn or restored, or a description was corrected. The strips follow.
   */
  showRevisions(revisions: readonly StripRevision[]): void;
  /**
   * The board as it will be frozen if these are its revisions: everything on the canvas, with
   * every title strip saying the last one's label and date (ARCHITECTURE §7.3, step 3). The
   * canvas itself is not touched. Resolves undefined when the strips cannot be worked out: the
   * board's data has not been read, or their text could not be measured in time.
   */
  sceneForIssue(revisions: readonly StripRevision[]): Promise<readonly SceneElement[] | undefined>;

  /** Opens the paper chooser for a new sheet. */
  startPlacing(): void;
  /** Opens the paper chooser for an existing sheet. */
  startChanging(sheetId: string): void;
  closeDialog(): void;

  /** Places a sheet of this paper in the middle of the view and remembers the choice. */
  place(choice: SheetChoice): void;
  changePaper(sheetId: string, choice: SheetChoice): void;
  /** Moves a sheet this many places up (negative) or down the list, as one undo step. */
  move(sheetId: string, by: number): void;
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
  /**
   * Adds a sheet for each PDF page, in order, at the end of the sheet list and side by side in
   * the middle of the view, each with the page's picture behind it (IN-3). The pictures must be
   * on the canvas already. One step in the undo history. Returns the new sheets' ids, none when
   * this window may not change the board.
   */
  addPdfPages(pages: readonly PdfPage[]): readonly string[];

  dispose(): void;
}

/** A PDF page that becomes a sheet (IN-3). */
export interface PdfPage {
  /** The page's picture on the canvas. */
  readonly fileId: string;
  /** The page, or the region of it, in points. */
  readonly paper: Size;
}

/** How far around a crossing element the dimming reaches, in scene units: about a thick stroke. */
const DIM_PAD = 4;

const NO_SHEETS: readonly SheetInfo[] = [];
const STRIP_NOT_READY: StripState = {
  ready: false,
  variant: DEFAULT_STRIP_VARIANT,
  ownVariant: null,
  projectDefault: DEFAULT_STRIP_VARIANT,
  author: undefined,
};

/** The board's project, as far as a strip is concerned. */
interface StripProject {
  readonly id: string;
  /** Null for Unfiled: the strip then has no project field (TTL-2). */
  readonly name: string | null;
  readonly defaultVariant: StripVariant | undefined;
}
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
  const today = options.today ?? (() => stripDate(new Date()));
  const listeners = new Set<() => void>();
  let board: StripBoard | undefined;
  let project: StripProject | undefined;
  let stripStore: StripStore | undefined;
  /** The board's issued revisions, oldest first. Undefined until they have been read. */
  let revisions: readonly StripRevision[] | undefined;
  /** Counts the reads of project and author, so that an overtaken one is dropped. */
  let stripLoad = 0;
  let choiceStore: SheetChoiceStore | undefined;
  let choiceWasMade = false;
  let disposed = false;
  let sheetsKey = "[]";
  let state: SheetsState = {
    sheets: NO_SHEETS,
    dim: NO_DIM,
    moving: false,
    blank: true,
    dialog: undefined,
    choice: DEFAULT_SHEET_CHOICE,
    strip: STRIP_NOT_READY,
  };

  const update = (changes: Partial<SheetsState>) => {
    state = { ...state, ...changes };
    for (const listener of [...listeners]) listener();
  };

  /** What the reconciler is told about the board. Nothing, until the board's data is read. */
  const stripContext = (): StripContext | undefined => {
    const { strip } = state;
    if (!strip.ready || !board || !project || !revisions) return undefined;
    return stripContextWith(strip, board, project, revisions);
  };

  /** The strips of a board with these revisions: they say the label and date issued last. */
  const stripContextWith = (
    strip: StripState,
    of: StripBoard,
    inProject: StripProject,
    issued: readonly StripRevision[],
  ): StripContext => {
    const latest = issued.at(-1);
    return {
      variant: strip.variant,
      fields: {
        project: inProject.name,
        title: of.title,
        number: of.number,
        // A board that was never issued has no revision yet, and its date is today's.
        revision: latest?.label ?? NO_REVISION,
        date: latest?.date ?? today(),
        author: strip.author ?? null,
      },
      revisions: issued,
      measure: canvas.measureText,
    };
  };
  const context = (): ReconcileContext => ({
    strip: stripContext(),
    measure: canvas.measureText,
  });

  /**
   * Asks for the author's name the first time a strip that would show it is on the board
   * (TTL-3). Once the question has an answer, also "no name", it is never asked again.
   */
  const askAuthorOnce = () => {
    const { strip } = state;
    if (!strip.ready || strip.author !== undefined || strip.variant === "none") return;
    // A sheet made from a PDF page has a stamp, which does not say who drew it (TTL-4).
    const showsAuthor = state.sheets.some((sheet) => !sheet.fromPdf);
    if (!showsAuthor || state.dialog !== undefined || !canWrite()) return;
    update({ dialog: { kind: "author", first: true } });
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
      blank: !elements.some(isContent),
    });
    askAuthorOnce();
  };

  const runner: ReconcileRunner = startReconcileRunner({
    canvas,
    canWrite,
    getContext: context,
    onSettled,
  });
  // A strip waits for its font; when that has arrived the reconciler has work to do.
  const stopWaitingForText = canvas.onTextMeasurable(() => runner.requestRun());

  /** Works the strip's state out again from the board, its project and the author's name. */
  const refreshStrip = (author: string | null | undefined) => {
    if (!board || !project || !revisions) return;
    update({
      strip: {
        ready: true,
        variant: effectiveStripVariant(board.stripVariant, project.defaultVariant),
        ownVariant: board.stripVariant,
        projectDefault: effectiveStripVariant(null, project.defaultVariant),
        author,
      },
    });
    runner.requestRun();
  };

  // While something is dragged the dimming would stay behind at the old place, so it is taken
  // away for the duration. This runs on every change the canvas reports and is three reads.
  const stopWatching = canvas.onChange(() => {
    const appState = canvas.getAppState();
    const moving =
      appState.selectedElementsAreBeingDragged || appState.isResizing || appState.isRotating;
    if (moving !== state.moving) update({ moving });
  });

  /** Carries out one of the user's sheet actions as a single undo step. */
  const act = (
    change: (
      elements: readonly SceneElement[],
      context: ReconcileContext,
    ) => readonly SceneElement[],
  ): boolean => {
    if (disposed || !canWrite()) return false;
    const elements = canvas.getElements();
    const next = change(elements, context());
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
    if (act((elements, known) => addSheet(elements, { id, ...choice, rect }, known))) {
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

    showBoard(next, store) {
      stripStore = store;
      const previous = board;
      board = next;
      if (project && previous?.projectId === next.projectId) {
        const same =
          previous.title === next.title &&
          previous.number === next.number &&
          previous.stripVariant === next.stripVariant;
        if (!same) refreshStrip(state.strip.author);
        return;
      }
      stripLoad += 1;
      const load = stripLoad;
      const projectId = next.projectId;
      // The author's name is read once; from then on this window knows it. The same goes for
      // the board's revisions, which the editor reports afterwards whenever they change.
      const author = state.strip.ready ? Promise.resolve(state.strip.author) : store.loadAuthor();
      const issued = revisions ?? store.loadRevisions?.() ?? [];
      Promise.all([store.loadProject(projectId), author, issued]).then(
        ([record, name, history]) => {
          if (disposed || load !== stripLoad) return;
          // A report that came in while the read was under way is the later word.
          revisions ??= history;
          project = {
            id: projectId,
            name: projectId === UNFILED_PROJECT_ID ? null : (record?.name ?? null),
            defaultVariant: record?.defaultStripVariant,
          };
          refreshStrip(name === undefined ? undefined : normaliseAuthor(name));
        },
        (error: unknown) => console.error("The board's title strip data could not be read", error),
      );
    },

    setStripVariant(variant) {
      if (disposed || !canWrite() || !board || !state.strip.ready) return;
      if (board.stripVariant === variant) return;
      board = { ...board, stripVariant: variant };
      refreshStrip(state.strip.author);
      stripStore?.saveVariant(variant).catch((error: unknown) => {
        console.error("The title strip choice could not be stored", error);
      });
    },

    editAuthor() {
      if (state.strip.ready && canWrite()) update({ dialog: { kind: "author", first: false } });
    },

    saveAuthor(name) {
      const author = normaliseAuthor(name);
      update({ dialog: undefined });
      if (disposed || !state.strip.ready) return;
      stripStore?.saveAuthor(author).catch((error: unknown) => {
        console.error("The author's name could not be stored", error);
      });
      refreshStrip(author);
    },

    showRevisions(next) {
      revisions = next;
      if (!disposed && state.strip.ready) refreshStrip(state.strip.author);
    },

    async sceneForIssue(issued) {
      const waitUntil = Date.now() + STRIP_TEXT_WAIT_MS;
      for (;;) {
        const { strip } = state;
        if (disposed || !strip.ready || !board || !project) return undefined;
        // The strip rule leaves the strips as they are while their text cannot be measured.
        // That must not go unnoticed here: the frozen board would say the previous revision.
        let unmeasured = false;
        const base = stripContextWith(strip, board, project, issued);
        const result = reconcile(canvas.getElements() as readonly SceneElement[], {
          strip: {
            ...base,
            measure: (text, fontSize) => {
              const size = base.measure(text, fontSize);
              if (!size) unmeasured = true;
              return size;
            },
          },
        });
        if (!unmeasured) return result.elements;
        const left = waitUntil - Date.now();
        if (left <= 0) return undefined;
        // The font for these characters is on its way: look again when it is in.
        await new Promise<void>((resolve) => {
          const timer = setTimeout(done, left);
          const stop = canvas.onTextMeasurable(done);
          function done() {
            clearTimeout(timer);
            stop();
            resolve();
          }
        });
      }
    },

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
      act((elements, known) =>
        changeSheetPaper(elements, sheetId, choice.size, choice.orientation, known),
      );
    },

    move(sheetId, by) {
      act((elements, known) => moveSheet(elements, sheetId, by, known));
    },

    remove(sheetId) {
      act((elements, known) => removeSheet(elements, sheetId, known));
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
      // The sheet gets a strip along its bottom edge: the content is fitted above it.
      const { strip } = state;
      const stripRoom =
        strip.ready && strip.variant !== "none"
          ? stripRoomMm(strip.variant) + SHEET_FIT_STRIP_GAP_MM
          : SHEET_FIT_MARGIN_MM;
      const plan = fitSheet(bounds, paperFamily(state.choice.size), SHEET_FIT_MARGIN_MM, stripRoom);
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

    addPdfPages(pages) {
      if (pages.length === 0) return [];
      const taken = findSheets(canvas.getElements()).map((sheet) => rectOf(sheet.element));
      const centre = viewCentre();
      const added: NewPdfSheet[] = pages.map((page) => {
        const size = { width: ptToUnits(page.paper.width), height: ptToUnits(page.paper.height) };
        // Each goes to the right of the one before: a row, clear of the sheets already there.
        const rect = placeSheetRect(centre, size, taken);
        taken.push(rect);
        return { id: newId(), backgroundId: newId(), fileId: page.fileId, paper: page.paper, rect };
      });
      if (!act((elements, known) => addPdfSheets(elements, added, known))) return [];
      const ids = added.map((sheet) => sheet.id);
      canvas.showElements(ids, SHEET_VIEW_FILL);
      return ids;
    },

    dispose() {
      disposed = true;
      stopWatching();
      stopWaitingForText();
      runner.dispose();
      listeners.clear();
    },
  };
  return controller;
}
