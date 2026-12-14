import type { ItemRef, PlaceRef } from "@/core/explorer/items";

/**
 * What a screen around the Explorer can ask of it (Phase 19, D-081): Home's cards open the
 * Explorer's own row menu, its empty states start a new board or folder in the tree, and its
 * navigation and breadcrumb choose the row that matches what the main pane shows. A window
 * event, so the Explorer keeps its state to itself.
 */
export type ExplorerCommand =
  /** Opens the row menu of an item, anchored to `anchor` (a card's "…" button). */
  | { readonly type: "menu"; readonly item: ItemRef; readonly anchor: HTMLElement }
  /** Starts a new board or folder in a place, with its name field in the tree. */
  | { readonly type: "new"; readonly kind: "folder" | "board"; readonly place: PlaceRef }
  /** Selects one item, unfolding what is above it, or clears the selection. */
  | { readonly type: "select"; readonly item: ItemRef | null };

export const EXPLORER_COMMAND_EVENT = "triya:explorer-command";

export function sendExplorerCommand(command: ExplorerCommand): void {
  window.dispatchEvent(
    new CustomEvent<ExplorerCommand>(EXPLORER_COMMAND_EVENT, { detail: command }),
  );
}
