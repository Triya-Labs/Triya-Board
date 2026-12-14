/**
 * Which rows of the Explorer are selected (TREE-3), as a pure value. Rows are named by item key
 * (items.ts), so a selection survives the tree being read again: whatever still exists stays
 * selected, wherever it now is.
 */
export interface Selection {
  readonly keys: ReadonlySet<string>;
  /** Where a Shift range starts: the row picked last without Shift. */
  readonly anchor: string | null;
}

export const NO_SELECTION: Selection = { keys: new Set(), anchor: null };

/** Only this row: a plain click, or an arrow key. */
export function selectOnly(key: string): Selection {
  return { keys: new Set([key]), anchor: key };
}

/** Adds the row, or takes it out again: Ctrl/Cmd-click, Space, a check box in select mode. */
export function toggleSelected(selection: Selection, key: string): Selection {
  const keys = new Set(selection.keys);
  if (!keys.delete(key)) keys.add(key);
  return { keys, anchor: key };
}

/**
 * Every row from the anchor to this one, in the order shown: Shift-click, Shift+arrow. The
 * anchor stays, so the range can grow and shrink from it.
 */
export function selectRange(
  selection: Selection,
  rowKeys: readonly string[],
  key: string,
): Selection {
  const anchor = selection.anchor ?? key;
  const from = rowKeys.indexOf(anchor);
  const to = rowKeys.indexOf(key);
  if (from === -1 || to === -1) return selectOnly(key);
  const [start, end] = from <= to ? [from, to] : [to, from];
  return { keys: new Set(rowKeys.slice(start, end + 1)), anchor };
}

/** Rows that sit side by side in one place, as `parentOf` tells: Ctrl+A in the tree. */
export function selectSiblings(
  rowKeys: readonly string[],
  parentOf: (key: string) => string | null,
  key: string,
): Selection {
  const parent = parentOf(key);
  return { keys: new Set(rowKeys.filter((other) => parentOf(other) === parent)), anchor: key };
}

/** Keeps what still exists. The anchor goes if its row went. */
export function pruneSelection(selection: Selection, exists: (key: string) => boolean): Selection {
  const keys = [...selection.keys].filter(exists);
  if (keys.length === selection.keys.size && (!selection.anchor || exists(selection.anchor))) {
    return selection;
  }
  return {
    keys: new Set(keys),
    anchor: selection.anchor && exists(selection.anchor) ? selection.anchor : null,
  };
}
