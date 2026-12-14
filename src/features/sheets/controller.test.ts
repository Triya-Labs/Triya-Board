import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SHEET_FIT_MARGIN_MM,
  SHEET_FIT_STRIP_GAP_MM,
  TITLE_STRIP_HEIGHT_MM,
  TITLE_STRIP_INSET_MM,
} from "@/core/limits";
import type { StripVariant } from "@/core/model";
import type { SceneElement, SheetChoice } from "@/core/sheets";
import { mmToUnits, paperSize } from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
import type { StripRevision } from "@/smart";
import { fakeMeasure } from "@/smart/testSupport";
import type { StripBoard, StripStore } from "./controller";
import { createSheetsController } from "./controller";

type Versioned = SceneElement & { versionNonce: number };

const VIEW = { width: 1200, height: 800 };

/** The part of the canvas the controller and its runner use, driven by hand. */
function fakeCanvas(initial: readonly SceneElement[] = []) {
  let nonce = 1;
  const stamp = (element: SceneElement): Versioned => ({ ...element, versionNonce: nonce++ });
  let elements: Versioned[] = initial.map(stamp);
  const changeListeners = new Set<() => void>();
  const emit = () => {
    for (const listener of [...changeListeners]) listener();
  };
  const applied: boolean[] = [];
  const shown: { ids: readonly string[]; fill: number }[] = [];
  const state = {
    selected: [] as string[],
    dragging: false,
    scrollX: 0,
    scrollY: 0,
    zoom: 1,
    fontLoaded: true,
  };
  const textListeners = new Set<() => void>();
  const nothing = () => () => undefined;
  const canvas = {
    getElements: () => elements,
    getSelectedElementIds: () => state.selected,
    getAppState: () => ({
      ...VIEW,
      scrollX: state.scrollX,
      scrollY: state.scrollY,
      zoom: { value: state.zoom },
      selectedElementsAreBeingDragged: state.dragging,
      isResizing: false,
      isRotating: false,
    }),
    isBusy: () => state.dragging,
    onChange: (listener: () => void) => {
      changeListeners.add(listener);
      return () => void changeListeners.delete(listener);
    },
    onPointerDown: nothing,
    onPointerUp: nothing,
    applyElements: (wanted: readonly SceneElement[], options: { undoable: boolean }) => {
      applied.push(options.undoable);
      const before = new Set<SceneElement>(elements);
      elements = wanted.map((element) =>
        before.has(element) ? (element as Versioned) : stamp(element),
      );
      emit();
    },
    showElements: (ids: readonly string[], fill: number) => void shown.push({ ids, fill }),
    measureText: (value: string, fontSize: number) =>
      state.fontLoaded ? fakeMeasure(value, fontSize) : undefined,
    onTextMeasurable: (listener: () => void) => {
      textListeners.add(listener);
      return () => void textListeners.delete(listener);
    },
  } as unknown as CanvasApi;
  return {
    canvas,
    applied,
    shown,
    state,
    elements: () => elements,
    /** The user changes the drawing, and the runner gets its turn. */
    edit(change: (elements: readonly Versioned[]) => readonly SceneElement[]) {
      const before = new Set<SceneElement>(elements);
      elements = change(elements).map((element) =>
        before.has(element) ? (element as Versioned) : stamp(element),
      );
      emit();
      vi.runAllTimers();
    },
    emit,
    /** The strip's font arrives. */
    loadFont() {
      state.fontLoaded = true;
      for (const listener of [...textListeners]) listener();
      vi.runAllTimers();
    },
    textListeners,
  };
}

const shape = (id: string, x: number, y: number, width = 100, height = 60): SceneElement => ({
  id,
  type: "rectangle",
  x,
  y,
  width,
  height,
  angle: 0,
  frameId: null,
});

const text = (id: string, x: number, y: number, fontSize = 20): SceneElement => ({
  ...shape(id, x, y, 120, 25),
  type: "text",
  fontSize,
});

/** A sheet as it is stored: a frame with sheet metadata, A3 landscape, first in the list. */
const sheetFrame = (id: string, x: number, y: number, width: number, height: number) =>
  ({
    ...shape(id, x, y, width, height),
    type: "frame",
    name: "Sheet 1 — A3 landscape",
    customData: { triya: { v: 1, kind: "sheet", size: "A3", orientation: "landscape", order: 1 } },
  }) satisfies SceneElement;

function start(initial: readonly SceneElement[] = [], canWrite = true) {
  const fake = fakeCanvas(initial);
  let next = 1;
  const controller = createSheetsController({
    canvas: fake.canvas,
    canWrite: () => canWrite,
    newId: () => `sheet-${next++}`,
  });
  // The runner looks at the board once when it starts.
  vi.runAllTimers();
  return { ...fake, controller };
}

const A3 = paperSize("A3", "landscape");
const A4_PORTRAIT: SheetChoice = { size: "A4", orientation: "portrait" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("placing a sheet (SHT-1, SHT-2)", () => {
  it("places the sheet in the middle of the view, as one step, and brings it into view", () => {
    const { controller, applied, shown, state } = start();
    state.scrollX = -500;
    state.zoom = 2;
    controller.startPlacing();
    expect(controller.getState().dialog).toEqual({ kind: "place" });
    expect(controller.getState().choice).toEqual({ size: "A3", orientation: "landscape" });

    controller.place(controller.getState().choice);
    const [sheet] = controller.getState().sheets;
    expect(sheet).toMatchObject({ id: "sheet-1", number: 1, name: "Sheet 1 — A3 landscape" });
    // The middle of the view is (600 / 2 + 500, 400 / 2) in the drawing.
    expect((sheet?.rect.x ?? 0) + A3.width / 2).toBeCloseTo(800, 6);
    expect((sheet?.rect.y ?? 0) + A3.height / 2).toBeCloseTo(200, 6);
    expect(applied).toEqual([true]);
    expect(shown).toEqual([{ ids: ["sheet-1"], fill: 0.9 }]);
    expect(controller.getState().dialog).toBeUndefined();
  });

  it("places the next sheet beside the first, and offers the last choice again", () => {
    const { controller } = start();
    controller.place({ size: "A3", orientation: "landscape" });
    controller.place(A4_PORTRAIT);
    const [first, second] = controller.getState().sheets;
    expect(second).toMatchObject({ number: 2, name: "Sheet 2 — A4 portrait" });
    expect(second?.rect.x).toBeGreaterThanOrEqual((first?.rect.x ?? 0) + A3.width);
    expect(controller.getState().choice).toEqual(A4_PORTRAIT);
  });

  it("remembers the choice where it is told to, and starts from what is remembered there", async () => {
    const saved: SheetChoice[] = [];
    const { controller } = start();
    controller.rememberChoiceIn({
      load: async () => ({ size: "Tabloid", orientation: "portrait" }),
      save: async (choice) => void saved.push(choice),
    });
    await vi.runAllTimersAsync();
    expect(controller.getState().choice).toEqual({ size: "Tabloid", orientation: "portrait" });

    controller.place(A4_PORTRAIT);
    expect(saved).toEqual([A4_PORTRAIT]);
  });

  it("keeps a choice made while the remembered one was still on its way", async () => {
    const { controller } = start();
    controller.rememberChoiceIn({
      load: async () => ({ size: "Tabloid", orientation: "portrait" }),
      save: async () => undefined,
    });
    controller.place(A4_PORTRAIT);
    await vi.runAllTimersAsync();
    expect(controller.getState().choice).toEqual(A4_PORTRAIT);
  });

  it("ignores a remembered choice that is not a paper", async () => {
    const { controller } = start();
    controller.rememberChoiceIn({
      load: async () => ({ size: "B5", orientation: "sideways" }),
      save: async () => undefined,
    });
    await vi.runAllTimersAsync();
    expect(controller.getState().choice).toEqual({ size: "A3", orientation: "landscape" });
  });

  it("changes nothing in a window that may not write", () => {
    const { controller, applied, shown } = start([], false);
    controller.place(A4_PORTRAIT);
    controller.fit();
    expect(applied).toEqual([]);
    expect(shown).toEqual([]);
    expect(controller.getState().sheets).toEqual([]);
  });
});

describe("the sheet list's actions (SHT-4)", () => {
  it("moves, re-papers and removes a sheet, each as one step, and the list follows at once", () => {
    const { controller, applied, elements } = start([shape("a", 20, 20)]);
    controller.place({ size: "A3", orientation: "landscape" });
    controller.place(A4_PORTRAIT);
    applied.length = 0;

    controller.move("sheet-2", -1);
    expect(controller.getState().sheets.map((sheet) => sheet.name)).toEqual([
      "Sheet 1 — A4 portrait",
      "Sheet 2 — A3 landscape",
    ]);

    controller.startChanging("sheet-2");
    expect(controller.getState().dialog).toEqual({ kind: "change", sheetId: "sheet-2" });
    controller.changePaper("sheet-2", { size: "Letter", orientation: "landscape" });
    expect(controller.getState().dialog).toBeUndefined();
    expect(controller.getState().sheets[0]?.name).toBe("Sheet 1 — Letter landscape");
    // Changing a sheet's paper is not a choice for the next new sheet.
    expect(controller.getState().choice).toEqual(A4_PORTRAIT);

    controller.remove("sheet-2");
    expect(controller.getState().sheets.map((sheet) => sheet.name)).toEqual([
      "Sheet 1 — A3 landscape",
    ]);
    expect(applied).toEqual([true, true, true]);
    // What was drawn is still there.
    expect(elements().map((element) => element.id)).toContain("a");
  });

  it("does nothing for a move past the end of the list", () => {
    const { controller, applied } = start();
    controller.place({ size: "A3", orientation: "landscape" });
    applied.length = 0;
    controller.move("sheet-1", -1);
    controller.move("sheet-1", 1);
    expect(applied).toEqual([]);
  });

  it("brings a sheet into view without changing the board", () => {
    const { controller, applied, shown } = start();
    controller.place({ size: "A3", orientation: "landscape" });
    applied.length = 0;
    shown.length = 0;
    controller.jumpTo("sheet-1");
    expect(shown).toEqual([{ ids: ["sheet-1"], fill: 0.9 }]);
    expect(applied).toEqual([]);
  });

  it("says whether the board is blank, which is when Fit has nothing to work on (UI-12)", () => {
    const { controller, edit } = start();
    expect(controller.getState().blank).toBe(true);
    controller.place({ size: "A3", orientation: "landscape" });
    vi.runAllTimers();
    // A sheet alone is still nothing to fit a sheet around.
    expect(controller.getState().blank).toBe(true);
    edit((elements) => [...elements, shape("box", 5000, 5000)]);
    expect(controller.getState().blank).toBe(false);
  });
});

describe("fit a sheet around my content (SHT-5)", () => {
  it("says so when there is nothing to fit around", () => {
    const { controller, applied } = start();
    expect(controller.fit()).toEqual({ kind: "nothing", reason: "empty" });
    expect(applied).toEqual([]);
  });

  it("fits around what is on no sheet, and then has nothing left to fit", () => {
    const { controller, elements } = start([shape("a", 100, 100), shape("b", 300, 200)]);
    const proposal = controller.fit();
    expect(proposal).toMatchObject({
      kind: "plan",
      from: "unsheeted",
      textTooSmall: false,
      smallestTextPt: null,
      plan: { size: "A4", orientation: "landscape", scale: 1 },
    });
    expect(controller.getState().sheets[0]?.name).toBe("Sheet 1 — A4 landscape");
    expect(elements().find((element) => element.id === "a")?.frameId).toBe("sheet-1");

    expect(controller.fit()).toEqual({ kind: "nothing", reason: "all-on-sheets" });
    expect(controller.getState().sheets).toHaveLength(1);
  });

  it("fits around the selection when there is one", () => {
    const { controller, state } = start([shape("a", 100, 100), shape("b", 5000, 5000)]);
    state.selected = ["b"];
    const proposal = controller.fit();
    expect(proposal).toMatchObject({ kind: "plan", from: "selection", plan: { scale: 1 } });
    const [sheet] = controller.getState().sheets;
    expect((sheet?.rect.x ?? 0) + (sheet?.rect.width ?? 0) / 2).toBeCloseTo(5050, 6);
  });

  it("prefers the paper family of the last choice", () => {
    const { controller } = start([shape("a", 100, 100)]);
    controller.place({ size: "Tabloid", orientation: "landscape" });
    controller.remove("sheet-1");
    expect(controller.fit()).toMatchObject({ plan: { size: "Letter" } });
  });

  it("asks before placing a sheet on which text would print under 7 pt", () => {
    // 6 000 units wide: far more than A2, so the sheet prints at well under half size.
    const { controller, applied } = start([shape("a", 0, 0, 6000, 400), text("t", 50, 50)]);
    const proposal = controller.fit();
    if (proposal.kind !== "plan") throw new Error("There was something to fit around");
    expect(proposal.textTooSmall).toBe(true);
    expect(proposal.plan.size).toBe("A2");
    expect(proposal.smallestTextPt).toBeCloseTo(15 / proposal.plan.scale, 6);
    expect(proposal.smallestTextPt).toBeLessThan(7);
    // Nothing is placed yet.
    expect(applied).toEqual([]);
    expect(controller.getState().dialog).toEqual({ kind: "small-text", proposal });

    controller.closeDialog();
    expect(controller.getState().dialog).toBeUndefined();
    expect(applied).toEqual([]);

    controller.placeFit(proposal.plan);
    expect(applied).toEqual([true]);
    expect(controller.getState().sheets[0]).toMatchObject({ size: "A2" });
    expect(controller.getState().sheets[0]?.scale).toBeCloseTo(proposal.plan.scale, 6);
  });
});

describe("what the overlay is given (SHT-6)", () => {
  it("lists the box of every crossing shape, and the sheets to cut out of them", () => {
    const { controller, edit } = start();
    controller.place({ size: "A3", orientation: "landscape" });
    const [sheet] = controller.getState().sheets;
    if (!sheet) throw new Error("The sheet was not placed");
    expect(controller.getState().dim).toEqual({ sheets: [], crossing: [] });

    // One shape on the sheet, one across its right edge, one beside it.
    const edge = sheet.rect.x + sheet.rect.width;
    edit((elements) => [
      ...elements,
      shape("on", sheet.rect.x + 50, sheet.rect.y + 50),
      shape("across", edge - 50, sheet.rect.y + 50),
      shape("beside", edge + 400, sheet.rect.y + 50),
    ]);
    const { dim, sheets } = controller.getState();
    expect(sheets[0]?.crossingIds).toEqual(["across"]);
    expect(dim.sheets).toEqual([sheet.rect]);
    expect(dim.crossing).toHaveLength(1);
    // The box reaches a little past the shape, to cover its stroke.
    const xs = dim.crossing[0]?.map(([x]) => x) ?? [];
    expect(Math.min(...xs)).toBeCloseTo(edge - 54, 6);
    expect(Math.max(...xs)).toBeCloseTo(edge + 54, 6);
  });

  it("says when something is being dragged, and stops saying so when it has landed", () => {
    const { controller, state, emit, edit } = start([shape("a", 0, 0)]);
    const seen: boolean[] = [];
    controller.subscribe(() => seen.push(controller.getState().moving));
    state.dragging = true;
    emit();
    expect(controller.getState().moving).toBe(true);
    // While the drag goes on the runner does not look at the board.
    vi.runAllTimers();
    expect(controller.getState().moving).toBe(true);

    state.dragging = false;
    edit((elements) => elements.map((element) => ({ ...element, x: 40 })));
    expect(controller.getState().moving).toBe(false);
    expect(seen).toContain(true);
  });

  it("keeps the same list while the sheets say the same, whatever else is drawn", () => {
    const { controller, edit } = start();
    controller.place({ size: "A3", orientation: "landscape" });
    const before = controller.getState().sheets;
    const [sheet] = before;
    if (!sheet) throw new Error("The sheet was not placed");
    edit((elements) => [...elements, shape("far", sheet.rect.x + 9000, 0)]);
    expect(controller.getState().sheets).toBe(before);
    edit((elements) => [...elements, shape("on", sheet.rect.x + 50, sheet.rect.y + 50)]);
    expect(controller.getState().sheets).not.toBe(before);
  });
});

describe("the end of a board's sheets", () => {
  it("stops listening and acting once disposed", () => {
    const { controller, applied, edit } = start();
    let calls = 0;
    controller.subscribe(() => {
      calls += 1;
    });
    controller.dispose();
    controller.place(A4_PORTRAIT);
    edit((elements) => [...elements, shape("a", 0, 0)]);
    expect(applied).toEqual([]);
    expect(calls).toBe(0);
  });
});

describe("title strips (TTL-1, TTL-2, TTL-3)", () => {
  const BOARD: StripBoard = {
    projectId: "p1",
    title: "Strainer arrangement",
    number: "SK-001",
    stripVariant: null,
  };

  /** Where the strip's data comes from in these tests, and what was stored there. */
  function fakeStore(
    initial: {
      author?: string | null;
      project?: { name: string; defaultStripVariant: StripVariant | undefined } | null;
      /** The board's issued revisions, oldest first. Left out, the store cannot tell. */
      revisions?: readonly StripRevision[];
    } = {},
  ) {
    const saved = { authors: [] as (string | null)[], variants: [] as (StripVariant | null)[] };
    const project =
      initial.project === null
        ? undefined
        : (initial.project ?? { name: "Pump Station", defaultStripVariant: "minimal" as const });
    const store: StripStore = {
      loadProject: async () => project,
      loadAuthor: async () => initial.author,
      saveAuthor: async (name) => void saved.authors.push(name),
      saveVariant: async (variant) => void saved.variants.push(variant),
      ...(initial.revisions ? { loadRevisions: async () => initial.revisions ?? [] } : {}),
    };
    return { store, saved };
  }

  /** Lets the reads of project and author finish, and the reconciler have its turn. */
  async function settle() {
    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
    vi.runAllTimers();
  }

  async function startBoard(
    options: {
      initial?: readonly SceneElement[];
      board?: StripBoard;
      store?: Parameters<typeof fakeStore>[0];
      canWrite?: boolean;
      fontLoaded?: boolean;
    } = {},
  ) {
    const fake = fakeCanvas(options.initial ?? []);
    fake.state.fontLoaded = options.fontLoaded ?? true;
    let next = 1;
    const controller = createSheetsController({
      canvas: fake.canvas,
      canWrite: () => options.canWrite ?? true,
      newId: () => `sheet-${next++}`,
      today: () => "2026-12-05",
    });
    vi.runAllTimers();
    const stored = fakeStore(options.store);
    const board = options.board ?? BOARD;
    controller.showBoard(board, stored.store);
    await settle();
    return { ...fake, ...stored, controller, board };
  }

  const stripText = (elements: readonly SceneElement[], part: string, sheetId = "sheet-1") =>
    (
      elements.find((element) => element.id === `${sheetId}:strip:${part}`) as
        | { text?: string }
        | undefined
    )?.text;
  const stripParts = (elements: readonly SceneElement[]) =>
    elements.filter((element) => element.id.includes(":strip:"));

  it("makes no strip and asks nothing until the board's data has been read", () => {
    const { controller, elements } = start();
    expect(controller.getState().strip).toMatchObject({ ready: false, author: undefined });
    controller.place(A4_PORTRAIT);
    expect(elements().map((element) => element.type)).toEqual(["frame"]);
    expect(controller.getState().dialog).toBeUndefined();
  });

  it("places a sheet together with its filled-in strip, as one step", async () => {
    const { controller, elements, applied } = await startBoard({ store: { author: "S. Patil" } });
    expect(controller.getState().strip).toEqual({
      ready: true,
      variant: "minimal",
      ownVariant: null,
      projectDefault: "minimal",
      author: "S. Patil",
    });
    controller.place(A4_PORTRAIT);
    expect(applied).toEqual([true]);
    expect(stripText(elements(), "field:project")).toBe("Pump Station");
    expect(stripText(elements(), "field:title")).toBe("Strainer arrangement");
    expect(stripText(elements(), "field:number")).toBe("SK-001");
    expect(stripText(elements(), "field:revision")).toBe("–");
    expect(stripText(elements(), "field:date")).toBe("2026-12-05");
    expect(stripText(elements(), "field:sheet")).toBe("1 of 1");
    expect(stripText(elements(), "field:author")).toBe("S. Patil");
    expect(stripText(elements(), "field:scale")).toBe("NTS");
    // Nothing is left for the reconciler to do.
    vi.runAllTimers();
    expect(applied).toEqual([true]);
  });

  it("leaves the project out in Unfiled, and the number when the board has none", async () => {
    const { controller, elements } = await startBoard({
      board: { ...BOARD, projectId: "unfiled", number: null },
      store: { author: null, project: { name: "Unfiled", defaultStripVariant: "minimal" } },
    });
    controller.place(A4_PORTRAIT);
    expect(stripText(elements(), "field:title")).toBe("Strainer arrangement");
    expect(stripText(elements(), "field:project")).toBeUndefined();
    expect(stripText(elements(), "field:number")).toBeUndefined();
    expect(stripText(elements(), "field:author")).toBeUndefined();
  });

  it("updates the strip when the board is renamed or renumbered", async () => {
    const { controller, elements, applied, store } = await startBoard({ store: { author: null } });
    controller.place(A4_PORTRAIT);
    controller.showBoard({ ...BOARD, title: "Valve chamber", number: null }, store);
    vi.runAllTimers();
    expect(stripText(elements(), "field:title")).toBe("Valve chamber");
    expect(stripText(elements(), "field:number")).toBeUndefined();
    // The app's own doing: it is not a step the user could undo.
    expect(applied).toEqual([true, false]);
    // Telling it the same again changes nothing.
    controller.showBoard({ ...BOARD, title: "Valve chamber", number: null }, store);
    vi.runAllTimers();
    expect(applied).toEqual([true, false]);
  });

  it('updates "Sheet X of Y" on every sheet when the order changes', async () => {
    const { controller, elements } = await startBoard({ store: { author: null } });
    controller.place(A4_PORTRAIT);
    controller.place(A4_PORTRAIT);
    expect(stripText(elements(), "field:sheet", "sheet-1")).toBe("1 of 2");
    expect(stripText(elements(), "field:sheet", "sheet-2")).toBe("2 of 2");
    controller.move("sheet-2", -1);
    expect(stripText(elements(), "field:sheet", "sheet-1")).toBe("2 of 2");
    expect(stripText(elements(), "field:sheet", "sheet-2")).toBe("1 of 2");
    controller.remove("sheet-2");
    expect(stripText(elements(), "field:sheet", "sheet-1")).toBe("1 of 1");
    expect(stripParts(elements()).every((element) => element.id.startsWith("sheet-1:"))).toBe(true);
  });

  describe("the variant (TTL-1)", () => {
    it("follows the project's default until the board chooses its own", async () => {
      const { controller, elements, saved } = await startBoard({
        store: { author: null, project: { name: "Pump Station", defaultStripVariant: "none" } },
      });
      controller.place(A4_PORTRAIT);
      expect(controller.getState().strip).toMatchObject({ variant: "none", ownVariant: null });
      expect(stripParts(elements())).toEqual([]);

      controller.setStripVariant("minimal");
      vi.runAllTimers();
      expect(controller.getState().strip).toMatchObject({
        variant: "minimal",
        ownVariant: "minimal",
        projectDefault: "none",
      });
      expect(stripText(elements(), "field:title")).toBe("Strainer arrangement");
      expect(saved.variants).toEqual(["minimal"]);

      controller.setStripVariant(null);
      vi.runAllTimers();
      expect(controller.getState().strip).toMatchObject({ variant: "none", ownVariant: null });
      expect(stripParts(elements())).toEqual([]);
      expect(saved.variants).toEqual(["minimal", null]);
    });

    it("shows the revision table on Sheet 1 only", async () => {
      const { controller, elements } = await startBoard({
        board: { ...BOARD, stripVariant: "minimal-with-revisions" },
        store: { author: null },
      });
      controller.place(A4_PORTRAIT);
      controller.place(A4_PORTRAIT);
      const tableOn = (sheetId: string) =>
        elements().some((element) => element.id === `${sheetId}:strip:rev:frame`);
      expect([tableOn("sheet-1"), tableOn("sheet-2")]).toEqual([true, false]);
      expect(stripText(elements(), "rev:head:description")).toBe("DESCRIPTION");
    });

    it("uses minimal for a board whose project cannot be found", async () => {
      const { controller } = await startBoard({ store: { author: null, project: null } });
      expect(controller.getState().strip).toMatchObject({ ready: true, variant: "minimal" });
    });

    it("is not changed from a window that may not write", async () => {
      const { controller, saved } = await startBoard({ canWrite: false });
      controller.setStripVariant("none");
      expect(controller.getState().strip.variant).toBe("minimal");
      expect(saved.variants).toEqual([]);
    });
  });

  describe("the author's name (TTL-3)", () => {
    it("is asked for when the first strip is made, and the answer goes on the strip", async () => {
      const { controller, elements, saved } = await startBoard();
      expect(controller.getState().dialog).toBeUndefined();
      controller.place(A4_PORTRAIT);
      expect(controller.getState().dialog).toEqual({ kind: "author", first: true });
      expect(stripText(elements(), "field:author")).toBeUndefined();

      controller.saveAuthor("  S.  Patil ");
      vi.runAllTimers();
      expect(controller.getState().dialog).toBeUndefined();
      expect(controller.getState().strip.author).toBe("S. Patil");
      expect(saved.authors).toEqual(["S. Patil"]);
      expect(stripText(elements(), "field:author")).toBe("S. Patil");

      // Asked once: the next sheet brings no question.
      controller.place(A4_PORTRAIT);
      expect(controller.getState().dialog).toBeUndefined();
      expect(stripText(elements(), "field:author", "sheet-2")).toBe("S. Patil");
    });

    it("can be skipped, which is remembered as an answer", async () => {
      const { controller, elements, saved } = await startBoard();
      controller.place(A4_PORTRAIT);
      controller.saveAuthor(null);
      vi.runAllTimers();
      expect(saved.authors).toEqual([null]);
      expect(controller.getState().strip.author).toBeNull();
      expect(stripText(elements(), "field:author")).toBeUndefined();
      controller.place(A4_PORTRAIT);
      expect(controller.getState().dialog).toBeUndefined();
    });

    it("is not asked for when the device has an answer already", async () => {
      for (const author of ["S. Patil", null]) {
        const { controller } = await startBoard({ store: { author } });
        controller.place(A4_PORTRAIT);
        expect(controller.getState().dialog, String(author)).toBeUndefined();
      }
    });

    it("is not asked for when the board has no strip, or the window may not write", async () => {
      const none = await startBoard({ board: { ...BOARD, stripVariant: "none" } });
      none.controller.place(A4_PORTRAIT);
      expect(none.controller.getState().dialog).toBeUndefined();

      const viewer = await startBoard({
        canWrite: false,
        initial: [sheetFrame("s", 0, 0, A3.width, A3.height)],
      });
      expect(viewer.controller.getState().dialog).toBeUndefined();
    });

    it("is asked for when a board is opened whose sheets get their first strips", async () => {
      const { controller, elements, applied } = await startBoard({
        initial: [sheetFrame("s", 0, 0, A3.width, A3.height)],
      });
      expect(stripText(elements(), "field:title", "s")).toBe("Strainer arrangement");
      // Made by the app, outside the undo history.
      expect(applied).toEqual([false]);
      expect(controller.getState().dialog).toEqual({ kind: "author", first: true });
    });

    it("can be changed later, also back to no name", async () => {
      const { controller, elements, saved } = await startBoard({ store: { author: "S. Patil" } });
      controller.place(A4_PORTRAIT);
      controller.editAuthor();
      expect(controller.getState().dialog).toEqual({ kind: "author", first: false });
      controller.closeDialog();
      expect(saved.authors).toEqual([]);

      controller.editAuthor();
      controller.saveAuthor("A. Rao");
      vi.runAllTimers();
      expect(stripText(elements(), "field:author")).toBe("A. Rao");
      controller.saveAuthor("   ");
      vi.runAllTimers();
      expect(stripText(elements(), "field:author")).toBeUndefined();
      expect(saved.authors).toEqual(["A. Rao", null]);
    });
  });

  it("waits for the strip's font, and then makes the strip outside the undo history", async () => {
    const { controller, elements, applied, loadFont } = await startBoard({
      store: { author: null },
      fontLoaded: false,
    });
    controller.place(A4_PORTRAIT);
    vi.runAllTimers();
    expect(applied).toEqual([true]);
    expect(stripParts(elements())).toEqual([]);
    loadFont();
    expect(applied).toEqual([true, false]);
    expect(stripText(elements(), "field:title")).toBe("Strainer arrangement");
  });

  it("fits a sheet with room for the strip under the content", async () => {
    // As high as A4 landscape allows with its margins: without a strip it fits at scale 1.
    const content = shape("tall", 0, 0, 400, mmToUnits(210 - 2 * SHEET_FIT_MARGIN_MM));
    const plain = start([content]);
    expect(plain.controller.fit()).toMatchObject({ kind: "plan", plan: { scale: 1 } });

    const { controller } = await startBoard({ initial: [content], store: { author: null } });
    const proposal = controller.fit();
    if (proposal.kind !== "plan") throw new Error("Nothing was fitted");
    const { rect, scale } = proposal.plan;
    const room = mmToUnits(TITLE_STRIP_INSET_MM + TITLE_STRIP_HEIGHT_MM + SHEET_FIT_STRIP_GAP_MM);
    const under = rect.y + rect.height - (content.y + content.height);
    expect(under).toBeGreaterThanOrEqual(room * scale - 1e-6);
    // And still the margin above it.
    expect(content.y - rect.y).toBeGreaterThanOrEqual(
      mmToUnits(SHEET_FIT_MARGIN_MM) * scale - 1e-6,
    );
  });

  it("fits as before on a board without a strip", async () => {
    const content = shape("tall", 0, 0, 400, mmToUnits(210 - 2 * SHEET_FIT_MARGIN_MM));
    const { controller } = await startBoard({
      initial: [content],
      board: { ...BOARD, stripVariant: "none" },
    });
    const plain = start([content]).controller.fit();
    expect(plain).toMatchObject({ kind: "plan", plan: { scale: 1 } });
    expect(controller.fit()).toEqual(plain);
  });

  it("stops waiting for the font once disposed", async () => {
    const { controller, textListeners } = await startBoard();
    expect(textListeners.size).toBe(1);
    controller.dispose();
    expect(textListeners.size).toBe(0);
  });

  describe("revisions on the strip (REV-4, REV-9, TTL-2)", () => {
    const REV_A: StripRevision = { label: "A", date: "2026-11-02", description: "For review" };
    const REV_B: StripRevision = { label: "B", date: "2026-12-01", description: "Strainer moved" };

    it("says no revision and today's date on a board that was never issued", async () => {
      const { controller, elements } = await startBoard({ store: { author: null } });
      controller.place(A4_PORTRAIT);
      expect(stripText(elements(), "field:revision")).toBe("–");
      expect(stripText(elements(), "field:date")).toBe("2026-12-05");
    });

    it("says the label and date issued last, from the first strip on", async () => {
      const { controller, elements } = await startBoard({
        store: { author: null, revisions: [REV_A, REV_B] },
      });
      controller.place(A4_PORTRAIT);
      expect(stripText(elements(), "field:revision")).toBe("B");
      expect(stripText(elements(), "field:date")).toBe("2026-12-01");
    });

    it("follows when a revision is issued or withdrawn, outside the undo history", async () => {
      const { controller, elements, applied } = await startBoard({
        store: { author: null, revisions: [REV_A] },
      });
      controller.place(A4_PORTRAIT);
      expect(applied).toEqual([true]);

      controller.showRevisions([REV_A, REV_B]);
      vi.runAllTimers();
      expect(stripText(elements(), "field:revision")).toBe("B");
      expect(stripText(elements(), "field:date")).toBe("2026-12-01");
      expect(applied).toEqual([true, false]);

      controller.showRevisions([REV_A]);
      vi.runAllTimers();
      expect(stripText(elements(), "field:revision")).toBe("A");
      controller.showRevisions([]);
      vi.runAllTimers();
      expect(stripText(elements(), "field:revision")).toBe("–");
      expect(stripText(elements(), "field:date")).toBe("2026-12-05");
    });

    it("lists the revisions in the table on Sheet 1", async () => {
      const { controller, elements } = await startBoard({
        board: { ...BOARD, stripVariant: "minimal-with-revisions" },
        store: { author: null, revisions: [REV_A] },
      });
      controller.place(A4_PORTRAIT);
      const texts = () =>
        elements()
          .filter((element) => element.id.startsWith("sheet-1:strip:rev:"))
          .map((element) => (element as { text?: string }).text)
          .filter((text) => text !== undefined);
      expect(texts()).toEqual(expect.arrayContaining(["A", "2026-11-02", "For review"]));
      expect(texts()).not.toContain("Strainer moved");

      controller.showRevisions([REV_A, REV_B]);
      vi.runAllTimers();
      expect(texts()).toEqual(expect.arrayContaining(["B", "2026-12-01", "Strainer moved"]));
    });

    it("works out the board as it will be frozen without touching the canvas", async () => {
      const { controller, elements, applied } = await startBoard({
        store: { author: null, revisions: [REV_A] },
      });
      controller.place(A4_PORTRAIT);
      const before = elements();
      const appliedBefore = applied.length;

      const frozen = await controller.sceneForIssue([REV_A, REV_B]);
      if (!frozen) throw new Error("The board could not be worked out");
      expect(stripText(frozen, "field:revision")).toBe("B");
      expect(stripText(frozen, "field:date")).toBe("2026-12-01");
      // Everything else is the board as it is, sheet and scratch alike.
      expect(frozen.map((element) => element.id)).toEqual(before.map((element) => element.id));
      // The canvas still says Rev A, and nothing was put on it.
      expect(elements()).toBe(before);
      expect(stripText(elements(), "field:revision")).toBe("A");
      expect(applied.length).toBe(appliedBefore);

      // Once that revision is issued, the canvas comes to say exactly the same.
      controller.showRevisions([REV_A, REV_B]);
      vi.runAllTimers();
      const strip = (list: readonly SceneElement[]) =>
        stripParts(list).map(({ id, x, y, width, height, ...rest }) => ({
          id,
          x,
          y,
          width,
          height,
          text: (rest as { text?: string }).text,
        }));
      expect(strip(elements())).toEqual(strip(frozen));
    });

    it("cannot work the board out before its data has been read", async () => {
      const { controller } = start();
      await expect(controller.sceneForIssue([REV_A])).resolves.toBeUndefined();
    });

    it("waits for the strip's font before it freezes a strip, and gives up after a while", async () => {
      const { controller, state, loadFont } = await startBoard({ store: { author: null } });
      controller.place(A4_PORTRAIT);
      state.fontLoaded = false;

      let frozen: readonly SceneElement[] | undefined;
      const waiting = controller.sceneForIssue([REV_A]).then((result) => {
        frozen = result;
      });
      await Promise.resolve();
      expect(frozen).toBeUndefined();
      loadFont();
      await waiting;
      expect(frozen && stripText(frozen, "field:revision")).toBe("A");

      // A font that never arrives must not freeze a strip that says the wrong revision.
      state.fontLoaded = false;
      const never = controller.sceneForIssue([REV_A, REV_B]);
      await vi.advanceTimersByTimeAsync(60_000);
      await expect(never).resolves.toBeUndefined();
    });
  });
});
