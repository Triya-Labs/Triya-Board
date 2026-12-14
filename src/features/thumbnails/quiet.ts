import { THUMBNAIL_IDLE_TIMEOUT_MS, THUMBNAIL_QUIET_AFTER_POINTER_MS } from "@/core/limits";

/**
 * When a thumbnail may be made: no pointer down, none lifted in the last moments, and the
 * browser idle (D-075). Making one is a long task, so it waits for a pause in the work, never
 * during a stroke. The listeners are on pointer-down and pointer-up only, never on moves.
 */
export interface QuietWatch {
  /** Whether a pointer is down now. */
  readonly pointerDown: () => boolean;
  /** How many times a pointer has gone down so far. */
  readonly presses: () => number;
  /** Resolves at the next moment the page is quiet and idle. */
  readonly whenQuiet: () => Promise<void>;
}

export interface QuietOptions {
  readonly target: Pick<Window, "addEventListener">;
  readonly now: () => number;
  readonly wait: (ms: number) => Promise<void>;
  readonly idle: () => Promise<void>;
  readonly quietMs?: number;
}

export function createQuietWatch(options: QuietOptions): QuietWatch {
  const { target, now, wait, idle } = options;
  const quietMs = options.quietMs ?? THUMBNAIL_QUIET_AFTER_POINTER_MS;
  const down = new Set<number>();
  let presses = 0;
  let lastUp = Number.NEGATIVE_INFINITY;

  const listen = { capture: true, passive: true } as const;
  target.addEventListener(
    "pointerdown",
    (event) => {
      // The first pointer of a new touch: none is down any more, whatever an "up" lost on the
      // way may have left behind.
      if (event.isPrimary) down.clear();
      down.add(event.pointerId);
      presses += 1;
    },
    listen,
  );
  const lift = (event: PointerEvent) => {
    down.delete(event.pointerId);
    lastUp = now();
  };
  target.addEventListener("pointerup", lift, listen);
  target.addEventListener("pointercancel", lift, listen);
  // A window that loses focus mid-gesture may never hear its pointer go up. Only the window's own
  // blur counts: listening in the capture phase also hears every element that loses focus, and a
  // press that moves focus (Safari does, as the pointer goes down) must not count as lifted.
  target.addEventListener(
    "blur",
    (event) => {
      if (event.target === target) down.clear();
    },
    listen,
  );

  const busyFor = () => (down.size > 0 ? quietMs : lastUp + quietMs - now());

  return {
    pointerDown: () => down.size > 0,
    presses: () => presses,
    async whenQuiet() {
      for (;;) {
        const busy = busyFor();
        if (busy > 0) {
          await wait(Math.min(busy, quietMs));
          continue;
        }
        await idle();
        // The idle moment can come just after a new pointer went down.
        if (busyFor() <= 0) return;
      }
    },
  };
}

/** The browser's idle callback, or a short timer where there is none (Safari). */
export function browserIdle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => resolve(), { timeout: THUMBNAIL_IDLE_TIMEOUT_MS });
    } else {
      setTimeout(resolve, 50);
    }
  });
}

let pageWatch: QuietWatch | undefined;

/** The watch over this page, made the first time it is needed. */
export function quietWatch(): QuietWatch {
  pageWatch ??= createQuietWatch({
    target: window,
    now: () => performance.now(),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    idle: browserIdle,
  });
  return pageWatch;
}
