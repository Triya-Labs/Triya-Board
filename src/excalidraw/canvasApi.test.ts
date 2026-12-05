import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { describe, expect, it, vi } from "vitest";
import { createCanvasApi } from "./canvasApi";

type Listener = (...args: unknown[]) => void;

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
      appState: { currentItemRoughness: 1, currentItemFontFamily: 5 },
    });
    canvas.setStyle("clean");
    expect(updateScene).toHaveBeenLastCalledWith({
      appState: { currentItemRoughness: 0, currentItemFontFamily: 6 },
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
});
