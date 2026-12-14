import type { SheetOrientation, SheetSize } from "@/core/triyaMeta";

/**
 * The words the Sheets tab shows (UI-12). Kept apart from the components, so that unit tests
 * pin them.
 */

/** A sheet's paper as a chip: "A3 · L", "Letter · P". */
export function paperChip(size: SheetSize, orientation: SheetOrientation): string {
  return `${size} · ${orientation === "landscape" ? "L" : "P"}`;
}

/** Where the board's title strip comes from (TTL-1): its project, or the board itself. */
export function stripSource(own: boolean, projectDefaultName: string): string {
  return own
    ? `Chosen for this board · project default is ${projectDefaultName}`
    : `Project default · ${projectDefaultName}`;
}

/** The author line as the title strip prints it (TTL-3). */
export function authorLine(author: string | null | undefined): string {
  return `Drawn by: ${author ? author : "—"}`;
}

/** Why "Fit to drawing" cannot be used now, or null when it can (SHT-5). */
export function fitReason(blank: boolean): string | null {
  return blank ? "Draw something first: Fit to drawing puts a sheet around it." : null;
}

/**
 * Where a dragged sheet lands, from the pointer's height and the middles of the list's rows:
 * the number of places it moves, negative up the list (the drag handle, UI-12).
 */
export function dragPlaces(from: number, pointerY: number, middles: readonly number[]): number {
  let to = 0;
  for (const middle of middles) if (pointerY > middle) to += 1;
  // The row being dragged counts once: past its own middle it stays where it is.
  if (to > from) to -= 1;
  return to - from;
}
