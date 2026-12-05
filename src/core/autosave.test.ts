import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosaver } from "./autosave";

describe("createAutosaver", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves once the canvas has been quiet for the debounce time", async () => {
    const save = vi.fn(async () => undefined);
    const autosaver = createAutosaver({ debounceMs: 500, save });

    autosaver.touch();
    await vi.advanceTimersByTimeAsync(499);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("keeps waiting while changes keep coming, then saves once", async () => {
    const save = vi.fn(async () => undefined);
    const autosaver = createAutosaver({ debounceMs: 500, save });

    for (let i = 0; i < 10; i += 1) {
      autosaver.touch();
      await vi.advanceTimersByTimeAsync(300);
    }
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does not save when nothing was touched", async () => {
    const save = vi.fn(async () => undefined);
    const autosaver = createAutosaver({ debounceMs: 500, save });

    await autosaver.flush();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(save).not.toHaveBeenCalled();
  });

  it("flush saves at once and cancels the timer", async () => {
    const save = vi.fn(async () => undefined);
    const autosaver = createAutosaver({ debounceMs: 500, save });

    autosaver.touch();
    await autosaver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("never runs two saves at once, and saves again for changes made during a save", async () => {
    let active = 0;
    let mostActive = 0;
    const finish: Array<() => void> = [];
    const save = vi.fn(async () => {
      active += 1;
      mostActive = Math.max(mostActive, active);
      await new Promise<void>((resolve) => finish.push(resolve));
      active -= 1;
    });
    const autosaver = createAutosaver({ debounceMs: 500, save });

    autosaver.touch();
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);

    // A change arrives while the first save is still writing.
    autosaver.touch();
    const flushed = autosaver.flush();
    expect(save).toHaveBeenCalledTimes(1);

    finish.shift()?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(2);
    finish.shift()?.();
    await flushed;
    expect(mostActive).toBe(1);
  });

  it("reports a failed save and retries it on the next flush", async () => {
    const failure = new Error("disk full");
    const save = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(failure)
      .mockResolvedValue(undefined);
    const onError = vi.fn();
    const autosaver = createAutosaver({ debounceMs: 500, save, onError });

    autosaver.touch();
    await autosaver.flush();
    expect(onError).toHaveBeenCalledWith(failure);

    await autosaver.flush();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("does nothing after dispose", async () => {
    const save = vi.fn(async () => undefined);
    const autosaver = createAutosaver({ debounceMs: 500, save });

    autosaver.touch();
    autosaver.dispose();
    autosaver.touch();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(save).not.toHaveBeenCalled();
  });
});
