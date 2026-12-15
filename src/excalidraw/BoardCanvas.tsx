import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import type { PersistedAppState, StoredElement, StoredFile } from "@/core/model";
import type { Theme } from "@/core/theme";
import type { IconName } from "@/ui/icons";
import type { CanvasApi } from "./canvasApi";
import type { DockContent } from "./Dock";
import type { CanvasComponent } from "./loader";
import { loadedBoardCanvas, preloadBoardCanvas } from "./loader";

/**
 * The groups of the canvas menu (UI-8): the board itself, what can be put on it, what comes out
 * of it, how it looks, and help. Excalidraw's own items join the group they belong to.
 */
export type CanvasMenuGroup = "board" | "insert" | "output" | "view" | "help";

/** An entry Triya Board adds to the canvas menu. */
export interface CanvasMenuItem {
  /** Stable id. The item gets the test id `menu-<id>`. */
  readonly id: string;
  readonly label: string;
  readonly group: CanvasMenuGroup;
  /** Every item has an icon, on the grid of Excalidraw's own (UI-8). */
  readonly icon: IconName;
  /** Shown in the shortcut column, like Excalidraw's: "Shift+D". */
  readonly shortcut?: string;
  /** Also offered at the top of the toolbar's More tools menu (D-115). */
  readonly moreTools?: boolean;
  readonly onSelect: () => void;
}

/** What the canvas shows when it opens: a stored draft. */
export interface InitialScene {
  readonly elements: readonly StoredElement[];
  readonly appState: PersistedAppState;
  /** The image data the elements refer to. */
  readonly files: readonly StoredFile[];
  /**
   * Opens with the drawing in the middle of the view instead of at the stored scroll position.
   * For a drawing that has none yet.
   */
  readonly centreOnContent?: boolean;
}

export interface BoardCanvasProps {
  /** Screen theme. Controlled by the app shell. */
  readonly theme: Theme;
  /**
   * The drawing to open with. Read once, when the canvas mounts; give the canvas a new `key` to
   * load another. A promise lets the canvas start up while storage is still being read.
   */
  readonly initialScene?: InitialScene | Promise<InitialScene>;
  /** Shows the drawing without letting it be changed (STO-6). */
  readonly readOnly?: boolean;
  /** The board's title. Used as the file name when a picture is saved from the canvas. */
  readonly name?: string;
  /** Triya Board's own menu entries, each in its group with the canvas's built-in ones. */
  readonly menuItems?: readonly CanvasMenuItem[];
  /** Controls at the top right, before the canvas's sidebar button (UI-6: the PDF menu). */
  readonly topRight?: ReactNode;
  /**
   * Triya Board's own controls for the bottom bar, at its right end before help (UI-6: the view
   * group). Excalidraw has no bottom bar on narrow layouts, so everything here must also be
   * reachable from `menuItems`.
   */
  readonly footer?: ReactNode;
  /**
   * Something drawn over the canvas and under its toolbars, such as the sheet overlay. It is
   * rendered inside the canvas's own container, which it should fill with an absolutely
   * positioned element that takes no pointer events (see `canvas.css`).
   */
  readonly canvasLayer?: ReactNode;
  /**
   * The dock (UI-11): the right-hand sidebar with the Library (LIB-1, LIB-2), Sheets and
   * Revisions tabs, beside Excalidraw's own Find. Excalidraw's own library panel is never shown
   * (PRV-1).
   */
  readonly dock?: DockContent;
  /**
   * Called once the canvas shows `initialScene` and can be driven from outside. Changes from
   * this moment on are the user's.
   */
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
