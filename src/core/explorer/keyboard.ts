import type { Selection } from "./selection";
import { selectOnly, selectRange, selectSiblings, toggleSelected } from "./selection";

/**
 * The Explorer's keyboard, as a pure reducer (TREE-6): the WAI-ARIA tree pattern plus what an
 * IDE's file tree adds. It reads the rows as shown and returns one command; the component
 * carries it out. Nothing here is the only way to do anything: every command has a button or a
 * menu item for a finger too.
 */

/** A row as the keyboard needs it. */
export interface KeyRow {
  readonly key: string;
  readonly kind: "project" | "folder" | "board" | "new";
  readonly depth: number;
  /** Undefined for a board, which has nothing to fold. */
  readonly expanded?: boolean;
  /** What type-ahead matches: the name as shown. */
  readonly name: string;
}

export interface KeyPress {
  readonly key: string;
  readonly shift: boolean;
  /** Ctrl, or Cmd on a Mac. */
  readonly mod: boolean;
  readonly alt: boolean;
}

export type TreeCommand =
  | { readonly type: "focus"; readonly key: string; readonly selection?: Selection }
  | { readonly type: "select"; readonly selection: Selection }
  | { readonly type: "expand"; readonly key: string }
  | { readonly type: "collapse"; readonly key: string }
  | { readonly type: "open"; readonly key: string }
  | { readonly type: "rename"; readonly key: string }
  | { readonly type: "menu"; readonly key: string }
  | { readonly type: "trash" }
  | { readonly type: "cut" }
  | { readonly type: "paste"; readonly key: string }
  | { readonly type: "undo" }
  | { readonly type: "clear" }
  | { readonly type: "type-ahead"; readonly char: string };

/** The row a row sits in: the nearest row above with one level less. Null for a project. */
export function parentIndex(rows: readonly KeyRow[], index: number): number | null {
  const depth = rows[index]?.depth ?? 0;
  for (let at = index - 1; at >= 0; at -= 1) {
    if ((rows[at]?.depth ?? 0) < depth) return at;
  }
  return null;
}

/**
 * What a key does on the focused row. Returns null for a key the tree does not handle, which
 * then goes on to the page as usual.
 */
export function treeKey(
  rows: readonly KeyRow[],
  focusKey: string | null,
  selection: Selection,
  press: KeyPress,
): TreeCommand | null {
  if (rows.length === 0) return null;
  const keys = rows.map((row) => row.key);
  const found = focusKey === null ? -1 : keys.indexOf(focusKey);
  const index = found === -1 ? 0 : found;
  const row = rows[index];
  if (!row) return null;

  /** Moves the keyboard to another row; the selection follows it unless Ctrl is down. */
  const moveTo = (to: number): TreeCommand | null => {
    const target = rows[Math.max(0, Math.min(rows.length - 1, to))];
    if (!target) return null;
    if (press.mod) return { type: "focus", key: target.key };
    if (press.shift) {
      return {
        type: "focus",
        key: target.key,
        selection: selectRange(selection, keys, target.key),
      };
    }
    return { type: "focus", key: target.key, selection: selectOnly(target.key) };
  };

  switch (press.key) {
    case "ArrowDown":
      return moveTo(index + 1);
    case "ArrowUp":
      return moveTo(index - 1);
    case "Home":
      return moveTo(0);
    case "End":
      return moveTo(rows.length - 1);
    case "PageDown":
      return moveTo(index + 10);
    case "PageUp":
      return moveTo(index - 10);
    case "ArrowRight":
      if (row.expanded === false) return { type: "expand", key: row.key };
      if (row.expanded === true && (rows[index + 1]?.depth ?? -1) > row.depth) {
        return moveTo(index + 1);
      }
      return null;
    case "ArrowLeft": {
      if (row.expanded === true) return { type: "collapse", key: row.key };
      const parent = parentIndex(rows, index);
      return parent === null ? null : moveTo(parent);
    }
    case "Enter":
      if (row.kind === "board") return { type: "open", key: row.key };
      if (row.kind === "new") return null;
      return { type: row.expanded ? "collapse" : "expand", key: row.key };
    case " ":
      return { type: "select", selection: toggleSelected(selection, row.key) };
    case "F2":
      return { type: "rename", key: row.key };
    case "ContextMenu":
      return { type: "menu", key: row.key };
    case "F10":
      return press.shift ? { type: "menu", key: row.key } : null;
    case "Delete":
    case "Backspace":
      return press.key === "Delete" || press.mod ? { type: "trash" } : null;
    case "Escape":
      return selection.keys.size > 1 ? { type: "clear" } : null;
    default:
      break;
  }

  if (press.mod && !press.alt) {
    const letter = press.key.toLowerCase();
    if (letter === "a") {
      const parentOf = (key: string) => {
        const at = parentIndex(rows, keys.indexOf(key));
        return at === null ? null : (rows[at]?.key ?? null);
      };
      return { type: "select", selection: selectSiblings(keys, parentOf, row.key) };
    }
    if (letter === "x") return { type: "cut" };
    if (letter === "v") return { type: "paste", key: row.key };
    if (letter === "z" && !press.shift) return { type: "undo" };
    return null;
  }
  if (!press.alt && [...press.key].length === 1 && press.key !== " ") {
    return { type: "type-ahead", char: press.key };
  }
  return null;
}

/** Typed letters, gathered while they come quickly one after another. */
export interface TypeAhead {
  readonly text: string;
  readonly at: number;
}

/** Letters more than this far apart start a new search. */
export const TYPE_AHEAD_RESET_MS = 700;

export function addTypeAhead(previous: TypeAhead | null, char: string, now: number): TypeAhead {
  const fresh = previous === null || now - previous.at > TYPE_AHEAD_RESET_MS;
  return { text: (fresh ? "" : previous.text) + char.toLowerCase(), at: now };
}

/**
 * The row type-ahead lands on: the next one whose name starts with the letters typed, from the
 * focused row on (the focused row itself counts while more letters are typed, so "pu" stays on
 * "Pump"). Repeating one letter steps through the rows that start with it. −1 for none.
 */
export function typeAheadTarget(rows: readonly KeyRow[], from: number, text: string): number {
  if (text === "" || rows.length === 0) return -1;
  const repeated = [...text].every((char) => char === text[0]);
  const wanted = repeated && text.length > 1 ? (text[0] ?? "") : text;
  const startAt = text.length === 1 || repeated ? from + 1 : from;
  for (let step = 0; step < rows.length; step += 1) {
    const at = (((startAt + step) % rows.length) + rows.length) % rows.length;
    if ((rows[at]?.name ?? "").toLowerCase().startsWith(wanted)) return at;
  }
  return -1;
}
