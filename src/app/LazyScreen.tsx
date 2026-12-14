import type { ComponentType } from "react";
import { useEffect, useState } from "react";
import { Skeleton } from "@/ui/kit/Skeleton";

/** Downloads a screen. Must be the same function every time: it is what the screen is known by. */
export type ScreenLoader<Props> = () => Promise<ComponentType<Props>>;

/** Screens that have arrived, by their loader, so that a second visit shows them at once. */
const arrived = new Map<unknown, unknown>();

export interface LazyScreenProps<Props> {
  readonly load: ScreenLoader<Props>;
  /** The props of the screen itself. */
  readonly props: Props;
}

/**
 * A screen that is downloaded the first time it is shown. Like the canvas, it does not use
 * `React.lazy` with `<Suspense>`, which holds new content back for about 300 ms (DECISIONS
 * D-016); the screen appears the moment its code has arrived.
 */
export function LazyScreen<Props extends object>({ load, props }: LazyScreenProps<Props>) {
  // Two routes can show this component in the same place, one after the other, each with its
  // own loader. So the screen is looked up by the loader on every render, never remembered.
  const Screen = arrived.get(load) as ComponentType<Props> | undefined;
  const [, showArrival] = useState(0);
  const [failedLoader, setFailedLoader] = useState<unknown>();
  const failed = failedLoader === load;

  useEffect(() => {
    if (arrived.has(load)) return;
    let cancelled = false;
    load().then(
      (component) => {
        arrived.set(load, component);
        if (!cancelled) showArrival((count) => count + 1);
      },
      (error: unknown) => {
        console.error("A screen could not be loaded", error);
        // A loader is a function, so it must be wrapped or React would call it.
        if (!cancelled) setFailedLoader(() => load);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [load]);

  if (Screen) return <Screen {...props} />;
  if (failed) {
    return (
      <main className="tb-message" role="alert" data-testid="screen-load-failed">
        <h1>This screen could not be loaded</h1>
        <p>Check your connection, then reload.</p>
        <button
          type="button"
          className="tb-button tb-button--primary"
          onClick={() => window.location.reload()}
        >
          Reload
        </button>
      </main>
    );
  }
  // The start-up skeleton while the screen is on its way, never a blank page (UI-20).
  return <Skeleton />;
}
