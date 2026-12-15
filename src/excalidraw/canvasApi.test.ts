import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { describe, expect, it, vi } from "vitest";
import type { CanvasTools } from "./canvasApi";
import { createCanvasApi } from "./canvasApi";
import type { ExcalidrawElement } from "./types";

type Listener = (...args: unknown[]) => void;

/** For tests that never print: the parts the print tools are made of, all absent. */
const NO_PRINTING = {} as CanvasTools["print"];

function fakeExcalidrawApi() {
  const changeListeners = new Set<Listener>();
  const pointerUpListeners = new Set<Listener>();
  const elements = [{ id: "a", type: "rectangle" }];
  const appState = { theme: "light" };
  const files = {};
  const scrollToContent = vi.fn();
  const api = {
    getSceneElements: () => elements,
    getAppState: () => appState,
    getFiles: () => files,
    onChange: (listener: Listener) => {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },
    onPointerUp: (listener: Listener) => {
      pointerUpListeners.add(listener);
      return () => pointerUpListeners.delete(listener);
    },
    scrollToContent,
    // The wrapper is meant to expose only part of the real API; the fake only needs that part.
  } as unknown as ExcalidrawImperativeAPI;
  return { api, changeListeners, pointerUpListeners, elements, appState, files, scrollToContent };
}

describe("createCanvasApi", () => {
  it("reads elements, app state and files from the canvas", () => {
    const fake = fakeExcalidrawApi();
    const canvas = createCanvasApi(fake.api);
    expect(canvas.getElements()).toBe(fake.elements);
    expect(canvas.getAppState()).toBe(fake.appState);
    expect(canvas.getFiles()).toBe(fake.files);
  });

  it("notifies change listeners until they unsubscribe", () => {
    const fake = fakeExcalidrawApi();
    const canvas = createCanvasApi(fake.api);
    const listener = vi.fn();
    const stop = canvas.onChange(listener);
    for (const notify of fake.changeListeners) notify([], {}, {});
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith();
    stop();
    expect(fake.changeListeners.size).toBe(0);
  });

  it("notifies pointer-up listeners until they unsubscribe", () => {
    const fake = fakeExcalidrawApi();
    const canvas = createCanvasApi(fake.api);
    const listener = vi.fn();
    const stop = canvas.onPointerUp(listener);
    for (const notify of fake.pointerUpListeners) notify({}, {}, {});
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    expect(fake.pointerUpListeners.size).toBe(0);
  });

  it("fits the view to the content", () => {
    const fake = fakeExcalidrawApi();
    createCanvasApi(fake.api).scrollToContent();
    expect(fake.scrollToContent).toHaveBeenCalledWith(undefined, { fitToContent: true });
  });

  it("snapshots the scene with only the saved part of the app state", () => {
    const fake = fakeExcalidrawApi();
    Object.assign(fake.appState, { currentItemRoughness: 0, scrollX: 3, selectedElementIds: {} });
    Object.assign(fake.elements[0] as object, { versionNonce: 7 });
    const snapshot = createCanvasApi(fake.api).snapshotScene();
    expect(snapshot?.elements).toBe(fake.elements);
    expect(snapshot?.appState).toEqual({ currentItemRoughness: 0, scrollX: 3 });
  });

  it("the fingerprint follows the elements, their order and the saved app state", () => {
    const fake = fakeExcalidrawApi();
    const canvas = createCanvasApi(fake.api);
    const elements = fake.elements as Array<Record<string, unknown>>;
    Object.assign(elements[0] as object, { versionNonce: 7 });
    elements.push({ id: "b", type: "ellipse", versionNonce: 11 });
    const before = canvas.snapshotScene()?.fingerprint;
    expect(canvas.snapshotScene()?.fingerprint).toBe(before);

    Object.assign(elements[1] as object, { versionNonce: 12 });
    const edited = canvas.snapshotScene()?.fingerprint;
    expect(edited).not.toBe(before);

    elements.reverse();
    const reordered = canvas.snapshotScene()?.fingerprint;
    expect(reordered).not.toBe(edited);

    Object.assign(fake.appState, { scrollX: 99 });
    expect(canvas.snapshotScene()?.fingerprint).not.toBe(reordered);

    // Session state that is not saved does not count as a change.
    const settled = canvas.snapshotScene()?.fingerprint;
    Object.assign(fake.appState, { selectedElementIds: { a: true }, cursorButton: "down" });
    expect(canvas.snapshotScene()?.fingerprint).toBe(settled);
  });

  it("collects image data for storage and skips files the canvas has no data for", async () => {
    const fake = fakeExcalidrawApi();
    Object.assign(fake.files, {
      f1: { id: "f1", dataURL: "data:image/png;base64,AAEC", mimeType: "image/png", created: 1 },
    });
    const canvas = createCanvasApi(fake.api);
    expect(canvas.availableFileIds(["f1", "f2"])).toEqual(["f1"]);
    const files = canvas.collectFiles(["f1", "f2"]);
    expect(files.map((file) => file.id)).toEqual(["f1"]);
    expect(files[0]?.mimeType).toBe("image/png");
    expect([...new Uint8Array(await (files[0]?.blob ?? new Blob()).arrayBuffer())]).toEqual([
      0, 1, 2,
    ]);
  });

  it("sets the style for new shapes", () => {
    const fake = fakeExcalidrawApi();
    const updateScene = vi.fn();
    Object.assign(fake.api, { updateScene });
    const canvas = createCanvasApi(fake.api);
    canvas.setStyle("hand-drawn");
    expect(updateScene).toHaveBeenCalledWith({
      appState: {
        currentItemRoughness: 1,
        currentItemFontFamily: 5,
        currentItemRoundness: "round",
      },
    });
    canvas.setStyle("clean");
    expect(updateScene).toHaveBeenLastCalledWith({
      appState: {
        currentItemRoughness: 0,
        currentItemFontFamily: 6,
        currentItemRoundness: "sharp",
      },
    });
  });

  it("a canvas that has left the screen gives no snapshot, so it is never saved as empty", () => {
    const fake = fakeExcalidrawApi();
    let gone = false;
    const canvas = createCanvasApi(fake.api, () => gone);
    expect(canvas.snapshotScene()).toBeDefined();
    gone = true;
    expect(canvas.snapshotScene()).toBeUndefined();
    expect(canvas.collectFiles(["f1"])).toEqual([]);
    expect(canvas.availableFileIds(["f1"])).toEqual([]);
  });

  describe("changing the scene from outside", () => {
    const tools: CanvasTools = {
      withChanges: (element, changes) =>
        ({ ...element, ...changes, version: element.version + 1 }) as ExcalidrawElement,
      complete: (elements) => elements.map((element) => ({ ...element, version: 1 })) as never,
      capture: { undoable: "IMMEDIATELY", never: "NEVER" },
      text: {
        measure: (text, fontSize) => ({
          width: text.length * fontSize,
          height: fontSize,
          lineHeight: 1,
        }),
        onReady: () => () => undefined,
      },
      drawSheet: () => {
        throw new Error("not used here");
      },
      print: NO_PRINTING,
    };
    const busyFlags = {
      isResizing: false,
      isRotating: false,
      selectedElementsAreBeingDragged: false,
      newElement: null,
      multiElement: null,
      selectionElement: null,
      editingTextElement: null,
      editingFrame: null,
    };

    function sceneApi() {
      const fake = fakeExcalidrawApi();
      const deleted = { id: "gone", type: "rectangle", version: 1, isDeleted: true };
      const live = { id: "a", type: "rectangle", version: 1, isDeleted: false, x: 0 };
      const updateScene = vi.fn();
      Object.assign(fake.api, {
        updateScene,
        getSceneElements: () => [live],
        getSceneElementsIncludingDeleted: () => [deleted, live],
      });
      Object.assign(fake.appState, busyFlags, { selectedElementIds: {} });
      return {
        ...fake,
        deleted,
        live,
        updateScene,
        canvas: createCanvasApi(fake.api, () => false, tools),
      };
    }

    it("puts the app's own corrections on the canvas outside the undo history", () => {
      const { canvas, live, deleted, updateScene } = sceneApi();
      canvas.applyElements([{ ...live, x: 5 }] as never, { undoable: false });
      expect(updateScene).toHaveBeenCalledWith({
        elements: [deleted, { ...live, x: 5, version: 2 }],
        captureUpdate: "NEVER",
      });
    });

    it("puts a user's action on the canvas as one undo step", () => {
      const { canvas, live, updateScene } = sceneApi();
      const sheet = { id: "s", type: "frame", x: 0, y: 0, width: 10, height: 10 };
      canvas.applyElements([live, sheet] as never, { undoable: true });
      const update = updateScene.mock.calls[0]?.[0];
      expect(update.captureUpdate).toBe("IMMEDIATELY");
      expect(update.elements.map((element: { id: string }) => element.id)).toEqual([
        "gone",
        "a",
        "s",
      ]);
      expect(update.appState).toBeUndefined();
    });

    it("leaves the canvas alone when the wanted scene is already there", () => {
      const { canvas, live, updateScene } = sceneApi();
      canvas.applyElements([live] as never, { undoable: false });
      expect(updateScene).not.toHaveBeenCalled();
    });

    it("leaves a canvas alone that has left the screen", () => {
      const fake = sceneApi();
      const canvas = createCanvasApi(fake.api, () => true, tools);
      canvas.applyElements([] as never, { undoable: true });
      canvas.showElements(["a"], 0.9);
      expect(fake.updateScene).not.toHaveBeenCalled();
      expect(fake.scrollToContent).not.toHaveBeenCalled();
    });

    it("reports the user as busy during a drag, a resize, a new shape, text or a frame's name", () => {
      const { canvas, appState } = sceneApi();
      expect(canvas.isBusy()).toBe(false);
      const busyWhen: Record<string, unknown> = {
        isResizing: true,
        isRotating: true,
        selectedElementsAreBeingDragged: true,
        newElement: {},
        multiElement: {},
        selectionElement: {},
        editingTextElement: {},
        editingFrame: "frame-id",
      };
      for (const [flag, value] of Object.entries(busyWhen)) {
        Object.assign(appState, busyFlags, { [flag]: value });
        expect(canvas.isBusy(), flag).toBe(true);
      }
    });

    it("lists the selected elements", () => {
      const { canvas, appState } = sceneApi();
      Object.assign(appState, { selectedElementIds: { a: true, b: true } });
      expect(canvas.getSelectedElementIds()).toEqual(["a", "b"]);
    });

    it("brings elements into view, filling a share of it", () => {
      const { canvas, live, scrollToContent } = sceneApi();
      canvas.showElements(["a", "not-there"], 0.9);
      expect(scrollToContent).toHaveBeenCalledWith([live], {
        fitToViewport: true,
        viewportZoomFactor: 0.9,
        animate: true,
        duration: 250,
      });
      canvas.showElements(["not-there"], 0.9);
      expect(scrollToContent).toHaveBeenCalledTimes(1);
    });

    it("passes on pointer-down and scroll changes until the listener unsubscribes", () => {
      const fake = fakeExcalidrawApi();
      const down = new Set<Listener>();
      const scroll = new Set<Listener>();
      const subscribe = (listeners: Set<Listener>) => (listener: Listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      };
      Object.assign(fake.api, {
        onPointerDown: subscribe(down),
        onScrollChange: subscribe(scroll),
      });
      const canvas = createCanvasApi(fake.api);
      const onDown = vi.fn();
      const onScroll = vi.fn();
      const stopDown = canvas.onPointerDown(onDown);
      const stopScroll = canvas.onScrollChange(onScroll);
      for (const notify of down) {
        notify(
          { type: "custom", customType: "triya-balloon" },
          {},
          { pointerId: 3, pointerType: "pen", clientX: 10, clientY: 20 },
        );
      }
      for (const notify of scroll) notify(1, 2, { value: 1 });
      // Which tool was active and where the pointer went down, for the annotation tools.
      expect(onDown).toHaveBeenCalledWith({
        tool: "custom:triya-balloon",
        pointerId: 3,
        pointerType: "pen",
        clientX: 10,
        clientY: 20,
      });
      expect(onScroll).toHaveBeenCalledWith();
      stopDown();
      stopScroll();
      expect(down.size + scroll.size).toBe(0);
    });
  });
  describe("a sheet as a picture", () => {
    /** A stand-in for the canvas Excalidraw draws on: it hands out bytes, and remembers. */
    function fakeDrawing(blob: Blob | null) {
      const drawn = {
        width: 40,
        height: 30,
        toBlob: vi.fn((done: (blob: Blob | null) => void, type: string, quality: number) => {
          drawn.asked = { type, quality };
          done(blob);
        }),
        asked: undefined as { type: string; quality: number } | undefined,
      };
      return drawn;
    }
    const toolsDrawing = (drawn: unknown, seen: unknown[]): CanvasTools =>
      ({
        drawSheet: async (request: unknown, files: unknown) => {
          seen.push([request, files]);
          return drawn as HTMLCanvasElement;
        },
      }) as unknown as CanvasTools;
    const request = {
      elements: [],
      frame: { id: "sheet", type: "frame", x: 0, y: 0, width: 4, height: 3 },
      width: 40,
      height: 30,
      quality: 0.9,
    };

    it("is drawn from the given elements with the canvas's images, as JPEG bytes", async () => {
      const fake = fakeExcalidrawApi();
      const drawn = fakeDrawing(new Blob([new Uint8Array([1, 2, 3])]));
      const seen: unknown[] = [];
      const canvas = createCanvasApi(fake.api, () => false, toolsDrawing(drawn, seen));

      const picture = await canvas.renderSheetImage(request);

      expect(seen).toEqual([[request, fake.files]]);
      expect(drawn.asked).toEqual({ type: "image/jpeg", quality: 0.9 });
      expect(picture).toEqual({ bytes: new Uint8Array([1, 2, 3]), width: 40, height: 30 });
      // The drawing's pixels are given back at once.
      expect([drawn.width, drawn.height]).toEqual([0, 0]);
    });

    it("fails when the browser cannot make the picture, or the canvas has left the screen", async () => {
      const fake = fakeExcalidrawApi();
      let gone = false;
      const canvas = createCanvasApi(fake.api, () => gone, toolsDrawing(fakeDrawing(null), []));
      await expect(canvas.renderSheetImage(request)).rejects.toThrow("could not be drawn");
      gone = true;
      await expect(canvas.renderSheetImage(request)).rejects.toThrow("left the screen");
    });
  });

  it("selects the given elements that are on the canvas, and only those", () => {
    const fake = fakeExcalidrawApi();
    const updateScene = vi.fn();
    Object.assign(fake.api, { updateScene });
    const canvas = createCanvasApi(fake.api);
    canvas.selectElements(["a", "not-there"]);
    expect(updateScene).toHaveBeenCalledWith({ appState: { selectedElementIds: { a: true } } });
  });

  describe("opening text for typing", () => {
    /** A canvas whose selection follows updateScene, with frames and Enter presses counted. */
    function editing() {
      const fake = fakeExcalidrawApi();
      const state = fake.appState as Record<string, unknown>;
      Object.assign(state, { selectedElementIds: {}, editingTextElement: null });
      Object.assign(fake.api, {
        updateScene: ({ appState }: { appState: Record<string, unknown> }) =>
          Object.assign(state, appState),
      });
      const presses: string[] = [];
      vi.useFakeTimers();
      vi.stubGlobal("requestAnimationFrame", (run: () => void) => setTimeout(run, 16));
      vi.stubGlobal(
        "KeyboardEvent",
        class {
          constructor(
            readonly type: string,
            readonly init: { key: string },
          ) {}
        },
      );
      vi.stubGlobal("document", {
        dispatchEvent: (event: { init: { key: string } }) => presses.push(event.init.key),
      });
      const done = () => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
      };
      return {
        canvas: createCanvasApi(fake.api),
        state,
        presses,
        done,
        changeListeners: fake.changeListeners,
      };
    }

    it("selects the element and presses Enter once its selection is drawn", () => {
      const { canvas, state, presses, done, changeListeners } = editing();
      canvas.editText("a");
      expect(state.selectedElementIds).toEqual({ a: true });
      expect(presses).toEqual([]);
      vi.advanceTimersByTime(16);
      expect(presses).toEqual(["Enter"]);
      // Excalidraw took it, and the typing was over quickly: nothing more is sent.
      state.editingTextElement = { id: "a" };
      for (const notify of changeListeners) notify([], state, {});
      state.editingTextElement = null;
      vi.advanceTimersByTime(1000);
      expect(presses).toEqual(["Enter"]);
      expect(changeListeners.size).toBe(0);
      done();
    });

    it("presses again a few times when the text did not open, and gives up after that", () => {
      const { canvas, presses, done, changeListeners } = editing();
      canvas.editText("a");
      vi.advanceTimersByTime(5000);
      expect(presses).toEqual(["Enter", "Enter", "Enter", "Enter"]);
      expect(changeListeners.size).toBe(0);
      done();
    });

    it("sends nothing once something else is selected", () => {
      const { canvas, state, presses, done } = editing();
      canvas.editText("a");
      state.selectedElementIds = { b: true };
      vi.advanceTimersByTime(5000);
      expect(presses).toEqual([]);
      done();
    });
  });

  describe("what the PDF engine asks for", () => {
    it("hands out the pictures the canvas holds, and nothing once it is gone", () => {
      const fake = fakeExcalidrawApi();
      const files = fake.api.getFiles() as unknown as Record<string, unknown>;
      files.f1 = { id: "f1", mimeType: "image/png", dataURL: "data:image/png;base64,AAAA" };
      files.loading = { id: "loading", mimeType: "image/png" };
      let gone = false;
      const print = createCanvasApi(fake.api, () => gone).printTools();
      expect(print.image("f1")).toEqual({
        mimeType: "image/png",
        dataURL: "data:image/png;base64,AAAA",
      });
      expect(print.image("loading")).toBeUndefined();
      expect(print.image("unknown")).toBeUndefined();
      gone = true;
      expect(print.image("f1")).toBeUndefined();
    });

    it("gives the same tools every time, so what they have learnt is kept", () => {
      const canvas = createCanvasApi(fakeExcalidrawApi().api);
      expect(canvas.printTools()).toBe(canvas.printTools());
    });
  });
});
