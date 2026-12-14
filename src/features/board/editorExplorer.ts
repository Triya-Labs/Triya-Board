import { create } from "zustand";
import type { ItemRef } from "@/core/explorer/items";

/**
 * Whether the Explorer is open beside the canvas, and whether quick open is up (TREE-14,
 * Phase 21). Shared by the board's tools, which open them (the island's Explorer button, the
 * breadcrumb, the menu), and the side host, which shows them and stays mounted while the person
 * goes from board to board. Part of the board's tools chunk, never of the app shell.
 */

/** What the panel should show when it opens or is asked again: the open board, or an item. */
export interface PanelReveal {
  readonly target: "current" | ItemRef;
  readonly select: boolean;
  readonly focus: boolean;
}

interface EditorExplorerState {
  readonly open: boolean;
  readonly quickOpen: boolean;
  /** The newest thing the panel was asked to show. A new object each time. */
  readonly reveal: PanelReveal;
}

/** The panel is remembered open or closed on this device (REDESIGN.md §4.2). */
const OPEN_KEY = "triya:editor-explorer";

function readOpen(): boolean {
  try {
    return window.localStorage.getItem(OPEN_KEY) === "open";
  } catch {
    return false;
  }
}

function remember(open: boolean): void {
  try {
    window.localStorage.setItem(OPEN_KEY, open ? "open" : "closed");
  } catch {
    // Without local storage the panel is simply not remembered.
  }
}

export const useEditorExplorer = create<EditorExplorerState>(() => ({
  open: readOpen(),
  quickOpen: false,
  // On a board opened with the panel remembered open, the panel shows that board, quietly.
  reveal: { target: "current", select: false, focus: false },
}));

/** Opens the panel (or asks it again) on `reveal`. The keyboard goes into it by default. */
export function openExplorer(
  reveal: PanelReveal = { target: "current", select: false, focus: true },
): void {
  remember(true);
  useEditorExplorer.setState({ open: true, reveal });
}

export function closeExplorer(): void {
  remember(false);
  useEditorExplorer.setState({ open: false });
}

export function toggleExplorer(): void {
  if (useEditorExplorer.getState().open) closeExplorer();
  else openExplorer();
}

/** Shows the place a board is in: its folder, or its project (the breadcrumb, TREE-14). */
export function revealPlace(projectId: string, folderId: string | null): void {
  const target: ItemRef =
    folderId === null ? { kind: "project", id: projectId } : { kind: "folder", id: folderId };
  openExplorer({ target, select: true, focus: true });
}

export function setQuickOpen(quickOpen: boolean): void {
  useEditorExplorer.setState({ quickOpen });
}
