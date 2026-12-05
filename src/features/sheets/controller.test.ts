import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SceneElement, SheetChoice } from "@/core/sheets";
import { paperSize } from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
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
  };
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

  it("opens and closes the list", () => {
    const { controller } = start();
    controller.togglePanel();
    expect(controller.getState().panelOpen).toBe(true);
    controller.togglePanel();
    expect(controller.getState().panelOpen).toBe(false);
    controller.togglePanel();
    controller.closePanel();
    expect(controller.getState().panelOpen).toBe(false);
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
