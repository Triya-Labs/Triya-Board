/**
 * Where an anchored menu or popover goes (REDESIGN.md §4.2): below its button, else above,
 * aligned to the button's start edge and kept inside the window with a margin. When the window
 * cannot hold it either way, it becomes a sheet at the bottom of the screen.
 */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export type Placement =
  | {
      readonly kind: "anchored";
      readonly left: number;
      readonly top: number;
      readonly side: "below" | "above";
    }
  | { readonly kind: "sheet" };

/** Space kept between a popover and the edge of the window, and between it and its button. */
export const POPOVER_MARGIN_PX = 8;
export const POPOVER_GAP_PX = 4;

export function placePopover(
  anchor: Box,
  size: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number },
  align: "start" | "end" = "start",
): Placement {
  const m = POPOVER_MARGIN_PX;
  if (size.width > viewport.width - 2 * m) return { kind: "sheet" };
  const below = anchor.top + anchor.height + POPOVER_GAP_PX;
  const above = anchor.top - POPOVER_GAP_PX - size.height;
  let side: "below" | "above";
  if (below + size.height <= viewport.height - m) side = "below";
  else if (above >= m) side = "above";
  else return { kind: "sheet" };
  const preferred = align === "start" ? anchor.left : anchor.left + anchor.width - size.width;
  const left = Math.min(Math.max(preferred, m), viewport.width - m - size.width);
  return { kind: "anchored", left, top: side === "below" ? below : above, side };
}
