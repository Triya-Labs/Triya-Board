import { describe, expect, it, vi } from "vitest";
import { createLibraryHub } from "./library";

const item = (id: string, name?: string) => ({ id, ...(name ? { name } : {}), elements: [] });

describe("the canvas's library hub (LIB-2)", () => {
  it("reports items Excalidraw added by itself, not the ones the app loaded", async () => {
    const hub = createLibraryHub();
    const heard = vi.fn();
    hub.onAdded(heard);
    const loaded = await hub.loading(async () => {
      // What Excalidraw reports while the app loads is the app's own.
      hub.changed([item("a", "A"), item("b")]);
      return [item("a", "A"), item("b")];
    });
    expect(loaded).toEqual([
      { id: "a", name: "A", elements: [] },
      { id: "b", name: "", elements: [] },
    ]);
    expect(heard).not.toHaveBeenCalled();

    hub.changed([item("c", "C"), item("a", "A"), item("b")]);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith([{ id: "c", name: "C", elements: [] }]);

    // A removal, or the same library again, adds nothing.
    hub.changed([item("c", "C"), item("a", "A")]);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("keeps additions nobody heard, asks for the panel, and hands them over later", () => {
    const unheard = vi.fn();
    const hub = createLibraryHub(unheard);
    hub.changed([item("x")]);
    expect(unheard).toHaveBeenCalledTimes(1);

    const heard = vi.fn();
    const stop = hub.onAdded(heard);
    expect(heard).toHaveBeenCalledWith([{ id: "x", name: "", elements: [] }]);
    stop();

    const later = vi.fn();
    hub.onAdded(later);
    expect(later).not.toHaveBeenCalled();
  });

  it("reports what Excalidraw added while the app was loading, once the load is done", async () => {
    const hub = createLibraryHub();
    const heard = vi.fn();
    hub.onAdded(heard);
    await hub.loading(async () => {
      // A library file dropped on the canvas while the app gives Excalidraw its library.
      hub.changed([item("dropped", "Dropped")]);
      hub.changed([item("mine")]);
      expect(heard).not.toHaveBeenCalled();
      return [item("mine")];
    });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith([{ id: "dropped", name: "Dropped", elements: [] }]);
    // Reported once only.
    hub.changed([item("mine"), item("dropped", "Dropped")]);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
