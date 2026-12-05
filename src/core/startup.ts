/**
 * A one-shot signal for "start-up is over": the first screen is up and background work may begin
 * without slowing it down (PERF-1). Screens call `markSettled()` when they are ready; if none
 * does, the signal fires by itself after `fallbackMs`.
 */
export interface StartupSignal {
  /** Resolves once, `delayMs` after the first `markSettled()` call or after the fallback. */
  readonly settled: Promise<void>;
  /** Reports that the first screen is ready. Later calls do nothing. */
  markSettled(): void;
}

export function createStartupSignal(options: {
  readonly delayMs: number;
  readonly fallbackMs: number;
}): StartupSignal {
  let marked = false;
  let resolveSettled: () => void = () => undefined;
  const settled = new Promise<void>((resolve) => {
    resolveSettled = resolve;
  });

  const fallback = setTimeout(resolveSettled, options.fallbackMs);

  return {
    settled,
    markSettled() {
      if (marked) return;
      marked = true;
      clearTimeout(fallback);
      setTimeout(resolveSettled, options.delayMs);
    },
  };
}
