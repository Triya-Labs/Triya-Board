import type { StoredElement } from "@/core/model";

/**
 * The canvas's own library (LIB-1, LIB-2, ARCHITECTURE §10.5). Triya Board keeps the library in
 * storage and shows it in a panel of its own; Excalidraw is given the same items, as a standard
 * library file it reads itself, so that its "Add to library" and a library file dropped on the
 * canvas work, and so that the shapes the panel previews and places are the ones Excalidraw
 * restored.
 */

/** A library item as Excalidraw holds it, after it has read and repaired it. */
export interface CanvasLibraryItem {
  readonly id: string;
  /** Empty when the item has none. */
  readonly name: string;
  readonly elements: readonly StoredElement[];
}

/** The sidebar tab the library panel is in. Excalidraw's own library tab is never shown. */
export const LIBRARY_TAB = "triya-library";

/** What Excalidraw hands `onLibraryChange`: its whole library, as plain objects. */
interface ChangedItem {
  readonly id: string;
  readonly name?: string;
  readonly elements: readonly unknown[];
}

export function toCanvasLibraryItem(item: ChangedItem): CanvasLibraryItem {
  return {
    id: item.id,
    name: typeof item.name === "string" ? item.name : "",
    elements: item.elements as readonly StoredElement[],
  };
}

/**
 * Connects Excalidraw's `onLibraryChange` with the canvas API: tells the app about items that
 * Excalidraw put into its library by itself, and ignores the changes the app made.
 */
export interface LibraryHub {
  /** Excalidraw's `onLibraryChange`. */
  readonly changed: (items: readonly ChangedItem[]) => void;
  /** Runs a change the app makes; what Excalidraw reports meanwhile is the app's own. */
  loading(load: () => Promise<readonly ChangedItem[]>): Promise<CanvasLibraryItem[]>;
  /** Calls `listener` with items Excalidraw added by itself. Earlier ones arrive at once. */
  onAdded(listener: (items: CanvasLibraryItem[]) => void): () => void;
}

/**
 * `unheard` is called when Excalidraw added items while nobody listened: the canvas then opens
 * the library panel, which stores them.
 */
export function createLibraryHub(unheard?: () => void): LibraryHub {
  let known = new Set<string>();
  let busy = 0;
  const listeners = new Set<(items: CanvasLibraryItem[]) => void>();
  /** Added before anyone listened: the library panel loads after the canvas. */
  let waiting: CanvasLibraryItem[] = [];
  /**
   * New items Excalidraw reported while the app was loading the library: a file dropped on the
   * canvas just then. Those the app did not load are Excalidraw's own additions.
   */
  let duringLoad = new Map<string, CanvasLibraryItem>();

  const tell = (added: CanvasLibraryItem[]) => {
    if (added.length === 0) return;
    if (listeners.size === 0) {
      waiting = [...waiting, ...added];
      unheard?.();
      return;
    }
    for (const listener of [...listeners]) listener(added);
  };

  return {
    changed(items) {
      const added = items.filter((item) => !known.has(item.id)).map(toCanvasLibraryItem);
      if (busy > 0) {
        for (const item of added) duringLoad.set(item.id, item);
        return;
      }
      known = new Set(items.map((item) => item.id));
      tell(added);
    },

    async loading(load) {
      busy += 1;
      let loaded: CanvasLibraryItem[] = [];
      try {
        loaded = (await load()).map(toCanvasLibraryItem);
        for (const item of loaded) known.add(item.id);
        return loaded;
      } finally {
        busy -= 1;
        if (busy === 0) {
          const missed = [...duringLoad.values()].filter((item) => !known.has(item.id));
          duringLoad = new Map();
          for (const item of missed) known.add(item.id);
          tell(missed);
        }
      }
    },

    onAdded(listener) {
      listeners.add(listener);
      if (waiting.length > 0) {
        const early = waiting;
        waiting = [];
        listener(early);
      }
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
