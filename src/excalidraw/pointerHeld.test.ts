import { afterEach, describe, expect, it, vi } from "vitest";

/** A window that only dispatches events, enough for the pointer watcher. */
function fakeWindow(): EventTarget {
  const target = new EventTarget();
  vi.stubGlobal("window", target);
  return target;
}

function pointer(type: string, init: { button?: number; isPrimary?: boolean } = {}): Event {
  const event = new Event(type);
  Object.assign(event, { button: init.button ?? 0, isPrimary: init.isPrimary ?? true });
  return event;
}

describe("primaryPointerHeld", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("is held from a primary pointer down until it comes up", async () => {
    const target = fakeWindow();
    const { install, primaryPointerHeld } = await import("./pointerHeld");
    install();
    expect(primaryPointerHeld()).toBe(false);
    target.dispatchEvent(pointer("pointerdown"));
    expect(primaryPointerHeld()).toBe(true);
    target.dispatchEvent(pointer("pointerup"));
    expect(primaryPointerHeld()).toBe(false);
  });

  it("does not count a right click, whose pointer up Excalidraw's menu may take", async () => {
    const target = fakeWindow();
    const { install, primaryPointerHeld } = await import("./pointerHeld");
    install();
    target.dispatchEvent(pointer("pointerdown", { button: 2 }));
    expect(primaryPointerHeld()).toBe(false);
  });

  it("runs what waits for the release once, when the pointer comes up or is cancelled", async () => {
    const target = fakeWindow();
    const { afterPointerRelease, install } = await import("./pointerHeld");
    install();
    const now = vi.fn();
    afterPointerRelease(now);
    expect(now).toHaveBeenCalledTimes(1);

    const later = vi.fn();
    target.dispatchEvent(pointer("pointerdown"));
    afterPointerRelease(later);
    expect(later).not.toHaveBeenCalled();
    target.dispatchEvent(pointer("pointercancel"));
    expect(later).toHaveBeenCalledTimes(1);
    target.dispatchEvent(pointer("pointerup"));
    expect(later).toHaveBeenCalledTimes(1);
  });
});
