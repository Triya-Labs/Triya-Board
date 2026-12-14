/**
 * Arrow-key movement in a list of options: a menu, a tab list, a radio group (WAI-ARIA roving
 * focus). Disabled options are skipped; the ends wrap around.
 */
export type RovingKey = "next" | "previous" | "first" | "last";

/** The key a keyboard event means in a list laid out `orientation`, or null for any other key. */
export function rovingKey(
  key: string,
  orientation: "vertical" | "horizontal" | "both",
): RovingKey | null {
  if (key === "Home") return "first";
  if (key === "End") return "last";
  const vertical = orientation !== "horizontal";
  const horizontal = orientation !== "vertical";
  if ((vertical && key === "ArrowDown") || (horizontal && key === "ArrowRight")) return "next";
  if ((vertical && key === "ArrowUp") || (horizontal && key === "ArrowLeft")) return "previous";
  return null;
}

/**
 * The index to move to from `current` (−1 for none) among `count` options, where
 * `disabled(i)` says which cannot be chosen. Returns −1 when none can.
 */
export function moveIndex(
  current: number,
  count: number,
  move: RovingKey,
  disabled: (index: number) => boolean = () => false,
): number {
  if (count === 0) return -1;
  const step = move === "next" || move === "first" ? 1 : -1;
  let index: number;
  if (move === "first") index = -1;
  else if (move === "last") index = count;
  else if (current < 0) index = move === "next" ? -1 : count;
  else index = current;
  for (let tries = 0; tries < count; tries += 1) {
    index = (((index + step) % count) + count) % count;
    if (!disabled(index)) return index;
  }
  return -1;
}
