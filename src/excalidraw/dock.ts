/**
 * The dock (UI-11, REDESIGN.md §5.3): Excalidraw's own right-hand sidebar with one tab per view.
 * Library, Sheets and Revisions are Triya Board's panels; Find is Excalidraw's own search tab,
 * where it already lives. One tab is shown at a time. Pinned, the dock is kept open beside the
 * canvas when the window is wide enough (Excalidraw's `docked`); otherwise it lies over the
 * canvas and closes on a tap outside it or on Escape.
 *
 * This file holds the rules, kept apart from React so that unit tests can pin them.
 */

/** The dock's views. */
export type DockTab = "library" | "sheets" | "revisions" | "search";

export const DOCK_TABS: readonly DockTab[] = ["library", "sheets", "revisions", "search"];

/** Excalidraw's name for the sidebar the dock is. */
export const DOCK_SIDEBAR = "default";

/** The names the sidebar knows the tabs by. Find keeps Excalidraw's own name. */
const SIDEBAR_TABS: Readonly<Record<DockTab, string>> = {
  library: "triya-library",
  sheets: "triya-sheets",
  revisions: "triya-revisions",
  search: "search",
};

export const sidebarTab = (tab: DockTab): string => SIDEBAR_TABS[tab];

/** The dock tab a sidebar tab is, or undefined for one that is not the dock's (Excalidraw's library). */
export function dockTabOf(sidebarTabName: string | undefined): DockTab | undefined {
  return DOCK_TABS.find((tab) => SIDEBAR_TABS[tab] === sidebarTabName);
}

/** What Excalidraw keeps as `appState.openSidebar`. */
export interface OpenSidebar {
  readonly name: string;
  readonly tab?: string;
}

/**
 * How the dock is shown: not at all, over the canvas, or beside it. Excalidraw docks the sidebar
 * when it is asked to (pinned, or always for its own Find) and the canvas is wider than
 * `minWidth`; it does the same test itself (`canFitSidebar`).
 */
export type DockMode = "closed" | "overlay" | "docked";

export function dockMode(
  open: OpenSidebar | null | undefined,
  pinned: boolean,
  canvasWidth: number,
  minWidth: number,
): DockMode {
  if (open?.name !== DOCK_SIDEBAR) return "closed";
  const asked = pinned || open.tab === SIDEBAR_TABS.search;
  return asked && canvasWidth > minWidth ? "docked" : "overlay";
}

/** What the device remembers of the dock: the tab shown last and the pin. */
export interface DockMemory {
  readonly tab: DockTab;
  readonly pinned: boolean;
}

export const DEFAULT_DOCK_MEMORY: DockMemory = { tab: "library", pinned: false };

/** Reads the remembered dock, whatever was stored; anything unknown gives the default. */
export function parseDockMemory(value: unknown): DockMemory {
  if (typeof value !== "object" || value === null) return DEFAULT_DOCK_MEMORY;
  const { tab, pinned } = value as { tab?: unknown; pinned?: unknown };
  return {
    tab: DOCK_TABS.find((known) => known === tab) ?? DEFAULT_DOCK_MEMORY.tab,
    pinned: pinned === true,
  };
}

/** The label of a tab as the dock and the menus show it: "Sheets (2)". */
export function dockTabLabel(tab: DockTab, sheetCount?: number): string {
  switch (tab) {
    case "library":
      return "Library";
    case "sheets":
      return sheetCount === undefined ? "Sheets" : `Sheets (${sheetCount})`;
    case "revisions":
      return "Revisions";
    case "search":
      return "Find";
  }
}
