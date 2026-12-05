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
});
