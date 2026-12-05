import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStartupSignal } from "./startup";

describe("createStartupSignal (PERF-1)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function isSettled(promise: Promise<void>): Promise<boolean> {
    let settled = false;
    void promise.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    return settled;
  }

  it("settles a short while after the first screen reports that it is ready", async () => {
    const signal = createStartupSignal({ delayMs: 1000, fallbackMs: 8000 });
    expect(await isSettled(signal.settled)).toBe(false);

    signal.markSettled();
    await vi.advanceTimersByTimeAsync(999);
    expect(await isSettled(signal.settled)).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(await isSettled(signal.settled)).toBe(true);
  });

  it("settles by itself when no screen reports in", async () => {
    const signal = createStartupSignal({ delayMs: 1000, fallbackMs: 8000 });
    await vi.advanceTimersByTimeAsync(7999);
    expect(await isSettled(signal.settled)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await isSettled(signal.settled)).toBe(true);
  });

  it("does not settle early when the screen is ready just before the fallback", async () => {
    const signal = createStartupSignal({ delayMs: 1000, fallbackMs: 8000 });
    await vi.advanceTimersByTimeAsync(7900);
    signal.markSettled();
    await vi.advanceTimersByTimeAsync(500);
    expect(await isSettled(signal.settled)).toBe(false);
    await vi.advanceTimersByTimeAsync(500);
    expect(await isSettled(signal.settled)).toBe(true);
  });

  it("ignores repeated reports", async () => {
    const signal = createStartupSignal({ delayMs: 1000, fallbackMs: 8000 });
    signal.markSettled();
    await vi.advanceTimersByTimeAsync(900);
    signal.markSettled();
    await vi.advanceTimersByTimeAsync(100);
    expect(await isSettled(signal.settled)).toBe(true);
  });
});
