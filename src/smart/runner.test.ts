import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SceneElement } from "@/core/sheets";
import { paperSize } from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
import { startReconcileRunner } from "./runner";
import { shapeElement, sheetElement, sheetMeta } from "./testSupport";

type Versioned = SceneElement & { versionNonce: number };

/** The part of the canvas the runner uses, driven by hand. */
function fakeCanvas(initial: readonly SceneElement[]) {
  let nonce = 1;
  const stamp = (element: SceneElement): Versioned => ({ ...element, versionNonce: nonce++ });
  let elements: Versioned[] = initial.map(stamp);
  const listeners = {
    change: new Set<() => void>(),
    down: new Set<() => void>(),
    up: new Set<() => void>(),
  };
  const subscribe = (set: Set<() => void>) => (listener: () => void) => {
    set.add(listener);
    return () => void set.delete(listener);
  };
  const applied: { undoable: boolean; names: (string | null | undefined)[] }[] = [];
  const state = { busy: false };
  const emit = (set: Set<() => void>) => {
    for (const listener of [...set]) listener();
  };
  const canvas = {
    getElements: () => elements,
    isBusy: () => state.busy,
    onChange: subscribe(listeners.change),
    onPointerDown: subscribe(listeners.down),
    onPointerUp: subscribe(listeners.up),
    applyElements: (wanted: readonly SceneElement[], options: { undoable: boolean }) => {
      applied.push({ undoable: options.undoable, names: wanted.map((element) => element.name) });
      const before = new Map(elements.map((element) => [element.id, element]));
      elements = wanted.map((element) =>
        before.get(element.id) === element ? (element as Versioned) : stamp(element),
      );
      emit(listeners.change);
    },
  } as unknown as CanvasApi;
  return {
    canvas,
    applied,
    state,
    listeners,
    /** The user changes the scene. */
    edit(change: (elements: readonly Versioned[]) => readonly SceneElement[]) {
      const before = new Set<SceneElement>(elements);
      elements = change(elements).map((element) =>
        before.has(element) ? (element as Versioned) : stamp(element),
      );
      emit(listeners.change);
    },
    pointerDown: () => emit(listeners.down),
    pointerUp: () => emit(listeners.up),
    elements: () => elements,
  };
}

const A3 = paperSize("A3", "landscape");
const windowListeners = new Map<string, () => void>();

beforeEach(() => {
  vi.useFakeTimers();
  windowListeners.clear();
  vi.stubGlobal("window", {
    addEventListener: (type: string, listener: () => void) => windowListeners.set(type, listener),
    removeEventListener: (type: string) => windowListeners.delete(type),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the reconcile runner (ARCHITECTURE §6.4)", () => {
  it("reconciles the scene it starts with, outside the undo history", () => {
    const fake = fakeCanvas([sheetElement("a", sheetMeta(1), { name: "wrong" })]);
    const onSettled = vi.fn();
    startReconcileRunner({ canvas: fake.canvas, canWrite: () => true, onSettled });
    expect(fake.applied).toEqual([]);

    vi.runAllTimers();

    expect(fake.applied).toEqual([{ undoable: false, names: ["Sheet 1 — A3 landscape"] }]);
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(onSettled.mock.calls[0]?.[0]).toBe(fake.elements());
  });

  it("reports a scene that needs no change, and then stays quiet until it changes", () => {
    const fake = fakeCanvas([shapeElement("r", 0, 0)]);
    const onSettled = vi.fn();
    startReconcileRunner({ canvas: fake.canvas, canWrite: () => true, onSettled });
    vi.runAllTimers();
    expect(onSettled).toHaveBeenCalledTimes(1);

    // The canvas reports changes for things that are not the scene: a hover, a scroll.
    for (const listener of fake.listeners.change) listener();
    vi.runAllTimers();
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(fake.applied).toEqual([]);
  });

  it("does nothing on the change itself: the work waits for a task of its own", () => {
    const fake = fakeCanvas([]);
    const onSettled = vi.fn();
    startReconcileRunner({ canvas: fake.canvas, canWrite: () => true, onSettled });
    vi.runAllTimers();
    onSettled.mockClear();

    fake.edit(() => [sheetElement("a", sheetMeta(1))]);
    fake.edit((elements) => [...elements, shapeElement("r", 0, 0)]);
    expect(onSettled).not.toHaveBeenCalled();
    expect(fake.applied).toEqual([]);
    expect(vi.getTimerCount()).toBe(1);

    vi.runAllTimers();
    expect(fake.applied).toHaveLength(1);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it("never runs while the pointer is down, and runs after it is lifted", () => {
    const fake = fakeCanvas([sheetElement("a", sheetMeta(1), { name: "Sheet 1 — A3 landscape" })]);
    startReconcileRunner({ canvas: fake.canvas, canWrite: () => true });
    vi.runAllTimers();

    fake.pointerDown();
    // Mid-drag: the frame is being pulled out of shape, one pointer-move at a time.
    for (const width of [1700, 1800, 1900]) {
      fake.edit((elements) => elements.map((element) => ({ ...element, width })));
      vi.runAllTimers();
    }
    expect(fake.applied).toEqual([]);

    fake.pointerUp();
    vi.runAllTimers();
    expect(fake.applied).toHaveLength(1);
    const sheet = fake.elements()[0];
    expect(sheet?.width).toBe(1900);
    expect(sheet?.height).toBeCloseTo((1900 * A3.height) / A3.width, 6);
  });

  it("waits while the canvas says the user is busy: typing text, drawing, dragging", () => {
    const fake = fakeCanvas([]);
    startReconcileRunner({ canvas: fake.canvas, canWrite: () => true });
    vi.runAllTimers();

    fake.state.busy = true;
    fake.edit(() => [sheetElement("a", sheetMeta(1))]);
    vi.runAllTimers();
    expect(fake.applied).toEqual([]);

    // Excalidraw reports the end of the action as a change.
    fake.state.busy = false;
    for (const listener of fake.listeners.change) listener();
    vi.runAllTimers();
    expect(fake.applied).toHaveLength(1);
  });

  it("recovers when a pointer is cancelled and never lifted", () => {
    const fake = fakeCanvas([]);
    startReconcileRunner({ canvas: fake.canvas, canWrite: () => true });
    vi.runAllTimers();

    fake.pointerDown();
    fake.edit(() => [sheetElement("a", sheetMeta(1))]);
    windowListeners.get("pointercancel")?.();
    vi.runAllTimers();
    expect(fake.applied).toHaveLength(1);
  });

  it("uses where each sheet was to tell which edge was dragged", () => {
    const fake = fakeCanvas([sheetElement("a", sheetMeta(1), { name: "Sheet 1 — A3 landscape" })]);
    startReconcileRunner({ canvas: fake.canvas, canWrite: () => true });
    vi.runAllTimers();

    // The bottom edge is dragged down: only the height changes.
    fake.edit((elements) => elements.map((element) => ({ ...element, height: A3.height * 2 })));
    vi.runAllTimers();
    expect(fake.elements()[0]?.width).toBeCloseTo(A3.width * 2, 6);

    // And once more from the new size, so the remembered rectangle has moved on with the sheet.
    fake.edit((elements) => elements.map((element) => ({ ...element, height: A3.height * 3 })));
    vi.runAllTimers();
    expect(fake.elements()[0]?.width).toBeCloseTo(A3.width * 3, 6);
  });

  it("watches and reports in a read-only window, but changes nothing", () => {
    const fake = fakeCanvas([sheetElement("a", sheetMeta(1), { name: "wrong" })]);
    const onSettled = vi.fn();
    startReconcileRunner({ canvas: fake.canvas, canWrite: () => false, onSettled });
    vi.runAllTimers();
    expect(fake.applied).toEqual([]);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it("runs again on request, although the scene has not changed", () => {
    const fake = fakeCanvas([shapeElement("r", 0, 0)]);
    const onSettled = vi.fn();
    const getContext = vi.fn(() => ({}));
    const runner = startReconcileRunner({
      canvas: fake.canvas,
      canWrite: () => true,
      getContext,
      onSettled,
    });
    vi.runAllTimers();
    runner.requestRun();
    vi.runAllTimers();
    expect(getContext).toHaveBeenCalledTimes(2);
    expect(onSettled).toHaveBeenCalledTimes(2);
  });

  it("reports at once when told that the app itself has just settled the scene", () => {
    const fake = fakeCanvas([]);
    const onSettled = vi.fn();
    const runner = startReconcileRunner({ canvas: fake.canvas, canWrite: () => true, onSettled });
    vi.runAllTimers();
    onSettled.mockClear();

    fake.edit(() => [sheetElement("a", sheetMeta(1), { name: "Sheet 1 — A3 landscape" })]);
    runner.noteSettled();
    expect(onSettled).toHaveBeenCalledTimes(1);
    // The run that the change asked for finds nothing left to do.
    vi.runAllTimers();
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(fake.applied).toEqual([]);
  });

  it("stops for good when disposed", () => {
    const fake = fakeCanvas([]);
    const runner = startReconcileRunner({ canvas: fake.canvas, canWrite: () => true });
    vi.runAllTimers();
    runner.dispose();
    expect(fake.listeners.change.size + fake.listeners.down.size + fake.listeners.up.size).toBe(0);
    expect(windowListeners.size).toBe(0);
    fake.edit(() => [sheetElement("a", sheetMeta(1))]);
    vi.runAllTimers();
    expect(fake.applied).toEqual([]);
  });
});
