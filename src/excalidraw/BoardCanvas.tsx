import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import type { Theme } from "@/core/theme";
import type { CanvasApi } from "./canvasApi";
import type { CanvasComponent } from "./loader";
import { loadedBoardCanvas, preloadBoardCanvas } from "./loader";

/** An entry Triya Board adds to the top of the canvas menu. */
export interface CanvasMenuItem {
  /** Stable id. The item gets the test id `menu-<id>`. */
  readonly id: string;
  readonly label: string;
  readonly onSelect: () => void;
}

export interface BoardCanvasProps {
  /** Screen theme. Controlled by the app shell. */
  readonly theme: Theme;
  /** Triya Board's own menu entries, shown above the canvas's built-in ones. */
  readonly menuItems?: readonly CanvasMenuItem[];
  /** Called once the canvas can be driven from outside. */
  readonly onReady?: (canvas: CanvasApi) => void;
}

export interface BoardCanvasLoaderProps extends BoardCanvasProps {
  /** Shown while the canvas is being downloaded. */
  readonly loadingFallback?: ReactNode;
  /** Shown if the canvas could not be downloaded, for example offline on a first visit. */
  readonly errorFallback?: ReactNode;
}

/**
 * The board canvas: Excalidraw, locked down (PRV-1) and loaded on demand so that screens without
 * a canvas never pay for it. Render it in a positioned container.
 *
 * This deliberately does not use `React.lazy` with `<Suspense>`: React holds back content that
 * replaces a Suspense fallback for about 300 ms to avoid flicker, which would add that much to
 * every cold start of the editor (PERF-1, DECISIONS D-016).
 */
export function BoardCanvas({ loadingFallback, errorFallback, ...props }: BoardCanvasLoaderProps) {
  const [Canvas, setCanvas] = useState<CanvasComponent | undefined>(loadedBoardCanvas);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (Canvas) {
      return;
    }
    let cancelled = false;
    preloadBoardCanvas().then(
      (component) => {
        // A component is a function, so it must be wrapped or React would call it as an updater.
        if (!cancelled) setCanvas(() => component);
      },
      (error: unknown) => {
        console.error("The canvas could not be loaded", error);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [Canvas]);

  if (Canvas) {
    return <Canvas {...props} />;
  }
  return failed ? errorFallback : loadingFallback;
}
