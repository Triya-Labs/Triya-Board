import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Escape order (REDESIGN.md §5.4): the newest overlay closes first, wherever the keyboard is.
 * Runs against a stand-in window, since the unit tests have no DOM.
 */
class FakeKeyEvent extends Event {
  constructor(readonly key: string) {
    super("keydown", { cancelable: true });
  }
  readonly isComposing = false;
}

describe("overlay layers", () => {
  beforeEach(() => {
    vi.stubGlobal("window", new EventTarget());
    vi.resetModules();
  });
  afterEach(() => vi.unstubAllGlobals());

  const press = (key: string) => {
    const event = new FakeKeyEvent(key);
    (window as unknown as EventTarget).dispatchEvent(event);
    return event;
  };

  it("closes the newest overlay on Escape, then the one below it", async () => {
    const { pushLayer, openLayerCount } = await import("./layers");
    const dialog = vi.fn();
    const menu = vi.fn();
    const popDialog = pushLayer({ element: () => null, onEscape: dialog, opener: null });
    const popMenu = pushLayer({ element: () => null, onEscape: menu, opener: null });
    expect(openLayerCount()).toBe(2);

    expect(press("Escape").defaultPrevented).toBe(true);
    expect(menu).toHaveBeenCalledOnce();
    expect(dialog).not.toHaveBeenCalled();

    popMenu();
    press("Escape");
    expect(dialog).toHaveBeenCalledOnce();
    popDialog();
    expect(openLayerCount()).toBe(0);
  });

  it("leaves other keys and a page without overlays alone", async () => {
    const { pushLayer } = await import("./layers");
    const closed = vi.fn();
    const pop = pushLayer({ element: () => null, onEscape: closed, opener: null });
    expect(press("Enter").defaultPrevented).toBe(false);
    pop();
    expect(press("Escape").defaultPrevented).toBe(false);
    expect(closed).not.toHaveBeenCalled();
  });
});
