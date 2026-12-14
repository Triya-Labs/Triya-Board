import { describe, expect, it } from "vitest";
import { createQuietWatch } from "./quiet";

/** The rule that keeps thumbnail work off the drawing: no pointer down, a pause after one. */

function harness(quietMs = 1_000) {
  const listeners = new Map<string, ((event: Partial<PointerEvent>) => void)[]>();
  const clock = { time: 0 };
  let idles = 0;
  const target = {
    addEventListener: ((type: string, listener: (event: Partial<PointerEvent>) => void) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    }) as never,
  };
  const watch = createQuietWatch({
    target,
    now: () => clock.time,
    wait: async (ms) => {
      // A real turn of the event loop, so a test can lift the pointer in between.
      await new Promise((resolve) => setTimeout(resolve, 0));
      clock.time += ms;
    },
    idle: async () => {
      idles += 1;
    },
    quietMs,
  });
  const fire = (type: string, event: Partial<PointerEvent> = {}) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };
  return { watch, target, clock, fire, listeners, idles: () => idles };
}

describe("quiet watch", () => {
  it("listens to pointer down and up only, never to moves", () => {
    const { listeners } = harness();
    expect([...listeners.keys()].sort()).toEqual([
      "blur",
      "pointercancel",
      "pointerdown",
      "pointerup",
    ]);
  });

  it("is quiet at once when no pointer was used, after an idle moment", async () => {
    const test = harness();
    await test.watch.whenQuiet();
    expect(test.clock.time).toBe(0);
    expect(test.idles()).toBe(1);
  });

  it("waits while a pointer is down, and a pause after it is lifted", async () => {
    const test = harness(1_000);
    test.fire("pointerdown", { pointerId: 1, isPrimary: true });
    expect(test.watch.pointerDown()).toBe(true);
    let quiet = false;
    const waiting = test.watch.whenQuiet().then(() => {
      quiet = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Still down: the clock moves on, nothing is quiet.
    expect(quiet).toBe(false);
    test.fire("pointerup", { pointerId: 1 });
    const liftedAt = test.clock.time;
    await waiting;
    expect(test.clock.time - liftedAt).toBeGreaterThanOrEqual(1_000);
    expect(test.watch.presses()).toBe(1);
  });

  it("forgets pointers when the window loses focus, not when an element does", () => {
    const test = harness();
    test.fire("pointerdown", { pointerId: 1, isPrimary: true });
    // A button that loses focus as the press starts, heard in the capture phase.
    test.fire("blur", { target: {} as EventTarget });
    expect(test.watch.pointerDown()).toBe(true);
    test.fire("blur", { target: test.target as unknown as EventTarget });
    expect(test.watch.pointerDown()).toBe(false);
  });

  it("is not stuck by a lost pointer-up: a new first touch starts afresh", () => {
    const test = harness();
    test.fire("pointerdown", { pointerId: 7, isPrimary: true });
    // Its "up" never arrives; the next touch is a new primary pointer.
    test.fire("pointerdown", { pointerId: 8, isPrimary: true });
    test.fire("pointerup", { pointerId: 8 });
    expect(test.watch.pointerDown()).toBe(false);
  });

  it("keeps a second finger down when the first is lifted", () => {
    const test = harness();
    test.fire("pointerdown", { pointerId: 1, isPrimary: true });
    test.fire("pointerdown", { pointerId: 2, isPrimary: false });
    test.fire("pointerup", { pointerId: 1 });
    expect(test.watch.pointerDown()).toBe(true);
    test.fire("pointercancel", { pointerId: 2 });
    expect(test.watch.pointerDown()).toBe(false);
  });
});
