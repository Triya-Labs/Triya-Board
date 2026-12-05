import type { ComponentType } from "react";
import { useEffect, useState } from "react";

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
  const [Screen, setScreen] = useState(() => arrived.get(load) as ComponentType<Props> | undefined);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (Screen) return;
    let cancelled = false;
    load().then(
      (component) => {
        arrived.set(load, component);
        // A component is a function, so it must be wrapped or React would call it.
        if (!cancelled) setScreen(() => component);
      },
      (error: unknown) => {
        console.error("A screen could not be loaded", error);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [Screen, load]);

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
  // Nothing is drawn while the screen is on its way; it is a matter of milliseconds.
  return <main aria-busy="true" />;
}
