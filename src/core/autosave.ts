/**
 * Decides *when* a draft is saved (ARCHITECTURE §5.3): once the canvas has been quiet for
 * `debounceMs`, and at once when asked to flush (the page is being hidden or handed over).
 * What saving means is the caller's business.
 *
 * `touch()` is called on every canvas change, which can be many times a second while the pointer
 * moves, so it does nothing but note the time and make sure one timer is pending.
 */
export interface Autosaver {
  /** Notes that the canvas may have changed. Cheap. */
  touch(): void;
  /** Saves now if anything is pending, and resolves when storage is up to date. */
  flush(): Promise<void>;
  /** Stops the timer. Pending changes are not saved; call `flush()` first if they matter. */
  dispose(): void;
}

export interface AutosaverOptions {
  readonly debounceMs: number;
  /** Writes the current state. Called one at a time, never concurrently. */
  readonly save: () => Promise<void>;
  /** Called when `save` rejects. The change stays pending and is retried on the next save. */
  readonly onError?: (error: unknown) => void;
  /** The clock, replaceable in tests. */
  readonly now?: () => number;
}

export function createAutosaver(options: AutosaverOptions): Autosaver {
  const now = options.now ?? Date.now;
  let pending = false;
  let touchedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;
  let disposed = false;

  const schedule = (delayMs: number) => {
    timer = setTimeout(onTimer, delayMs);
  };

  const onTimer = () => {
    timer = undefined;
    const quietFor = now() - touchedAt;
    if (quietFor < options.debounceMs) {
      // Touched again since the timer was set: wait out the rest of the quiet period.
      schedule(options.debounceMs - quietFor);
      return;
    }
    void run();
  };

  const run = (): Promise<void> => {
    if (running) {
      // A save is in flight. Whatever is still pending when it ends is saved right after.
      return running.then(() => (pending ? run() : undefined));
    }
    if (!pending) return Promise.resolve();
    pending = false;
    const attempt = options
      .save()
      .catch((error: unknown) => {
        pending = true;
        options.onError?.(error);
      })
      .finally(() => {
        if (running === attempt) running = undefined;
      });
    running = attempt;
    return attempt;
  };

  return {
    touch() {
      if (disposed) return;
      pending = true;
      touchedAt = now();
      if (timer === undefined) schedule(options.debounceMs);
    },
    flush() {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      return run();
    },
    dispose() {
      disposed = true;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    },
  };
}
