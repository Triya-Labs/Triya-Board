import type { BoardRecord, FolderRecord } from "./model";
import { compareNames, folderSubtree } from "./tree";

/**
 * Home's collection of boards (UI-18, REDESIGN.md §4.4, DECISIONS D-080): one list of boards
 * seen as Recent, All boards, a project or folder, or search results, filtered by issue state
 * and sorted. Pure: the screen passes in what storage holds.
 */

/** What the main pane of Home shows. */
export type CollectionPlace =
  | { readonly kind: "recent" }
  | { readonly kind: "all" }
  | { readonly kind: "project"; readonly id: string }
  | { readonly kind: "folder"; readonly id: string };

export const RECENT_PLACE: CollectionPlace = { kind: "recent" };

/** Grid of cards with pictures, or the drawing register. */
export type CollectionView = "grid" | "list";

export function isCollectionView(value: unknown): value is CollectionView {
  return value === "grid" || value === "list";
}

/**
 * Where a board stands with its issues, as the Explorer's chip says it (TREE-1, REV-9): issued
 * and unchanged since, changed since its latest issue, or never issued.
 */
export type IssueState = "issued" | "draft" | "never";

/** The quick filters over the collection. */
export type QuickFilter = "all" | IssueState;

export const QUICK_FILTERS: readonly { readonly filter: QuickFilter; readonly name: string }[] = [
  { filter: "all", name: "All" },
  { filter: "issued", name: "Issued" },
  { filter: "draft", name: "Draft changes" },
  { filter: "never", name: "Never issued" },
];

export function isQuickFilter(value: unknown): value is QuickFilter {
  return QUICK_FILTERS.some((choice) => choice.filter === value);
}

/** A board's latest live revision: its label and its date of issue, `YYYY-MM-DD`. */
export interface LatestIssue {
  readonly label: string;
  readonly date: string;
}

/** What the collection can be ordered by. The register's columns use the same keys. */
export type CollectionSortKey = "opened" | "number" | "title" | "changed" | "issued" | "place";

export interface CollectionSort {
  readonly key: CollectionSortKey;
  readonly descending: boolean;
}

/** The orders offered in the sort menu, each with the direction it starts in. */
export const COLLECTION_SORTS: readonly {
  readonly key: CollectionSortKey;
  readonly name: string;
  readonly descending: boolean;
}[] = [
  { key: "opened", name: "Last opened", descending: true },
  { key: "number", name: "Number", descending: false },
  { key: "title", name: "Title", descending: false },
  { key: "changed", name: "Last changed", descending: true },
  { key: "issued", name: "Latest issue", descending: true },
  { key: "place", name: "Project", descending: false },
];

/** Last opened first: the default, because Home is for picking up work (REDESIGN.md §4.4). */
export const DEFAULT_SORT: CollectionSort = { key: "opened", descending: true };

export function isCollectionSort(value: unknown): value is CollectionSort {
  if (typeof value !== "object" || value === null) return false;
  const { key, descending } = value as { key?: unknown; descending?: unknown };
  return COLLECTION_SORTS.some((sort) => sort.key === key) && typeof descending === "boolean";
}

/** The order a column or menu entry starts in when it is chosen. */
export function startingSort(key: CollectionSortKey): CollectionSort {
  const known = COLLECTION_SORTS.find((sort) => sort.key === key);
  return { key, descending: known?.descending ?? false };
}

/** Choosing the order already in use turns it round; another starts in its own direction. */
export function nextSort(current: CollectionSort, key: CollectionSortKey): CollectionSort {
  return current.key === key ? { key, descending: !current.descending } : startingSort(key);
}

export function issueState(
  board: Pick<BoardRecord, "draftHash" | "issuedHash">,
  latest: LatestIssue | undefined,
): IssueState {
  if (latest === undefined || board.issuedHash === null) return "never";
  return board.draftHash === board.issuedHash ? "issued" : "draft";
}

/**
 * The boards a place holds. A project or a folder holds everything below it, so selecting a
 * folder shows the register of all its drawings, subfolders included. Recent holds the
 * `recentCount` boards opened last; the caller passes boards most recently opened first.
 */
export function boardsInPlace(
  place: CollectionPlace,
  boards: readonly BoardRecord[],
  folders: readonly FolderRecord[],
  recentCount: number,
): BoardRecord[] {
  switch (place.kind) {
    case "recent":
      return [...boards].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, recentCount);
    case "all":
      return [...boards];
    case "project":
      return boards.filter((board) => board.projectId === place.id);
    case "folder": {
      const inside = new Set(folderSubtree(folders, boards, place.id).boardIds);
      return boards.filter((board) => inside.has(board.id));
    }
  }
}

export function filterBoards<T extends Pick<BoardRecord, "id" | "draftHash" | "issuedHash">>(
  boards: readonly T[],
  filter: QuickFilter,
  issues: ReadonlyMap<string, LatestIssue>,
): T[] {
  if (filter === "all") return [...boards];
  return boards.filter((board) => issueState(board, issues.get(board.id)) === filter);
}

/** Compares two optional values; a missing value always goes last, whichever the direction. */
function compareMissingLast<V>(
  a: V | null | undefined,
  b: V | null | undefined,
  compare: (a: V, b: V) => number,
  descending: boolean,
): number {
  const aMissing = a === null || a === undefined || a === "";
  const bMissing = b === null || b === undefined || b === "";
  if (aMissing || bMissing) return aMissing === bMissing ? 0 : aMissing ? 1 : -1;
  const order = compare(a as V, b as V);
  return descending ? -order : order;
}

export interface SortContext {
  readonly issues: ReadonlyMap<string, LatestIssue>;
  /** Where a board is, in words, for the Project order. */
  readonly placeOf: (board: BoardRecord) => string;
}

/**
 * Orders boards by `sort`. Ties fall back to the number, then the title, so the order is the
 * same every time. Boards without a number or an issue go last in either direction.
 */
export function sortBoards(
  boards: readonly BoardRecord[],
  sort: CollectionSort,
  context: SortContext,
): BoardRecord[] {
  const { descending } = sort;
  const byNumber = (a: BoardRecord, b: BoardRecord, down = false) =>
    compareMissingLast(a.number, b.number, compareNames, down);
  const byTitle = (a: BoardRecord, b: BoardRecord, down = false) => {
    const order = compareNames(a.title, b.title);
    return down ? -order : order;
  };
  const byTime = (a: number, b: number) => (descending ? b - a : a - b);
  const tieBreak = (a: BoardRecord, b: BoardRecord) =>
    byNumber(a, b) || byTitle(a, b) || a.id.localeCompare(b.id);

  const compare = (a: BoardRecord, b: BoardRecord): number => {
    switch (sort.key) {
      case "opened":
        return byTime(a.lastOpenedAt, b.lastOpenedAt);
      case "changed":
        return byTime(a.updatedAt, b.updatedAt);
      case "number":
        return byNumber(a, b, descending) || byTitle(a, b);
      case "title":
        return byTitle(a, b, descending);
      case "place":
        return descending
          ? compareNames(context.placeOf(b), context.placeOf(a))
          : compareNames(context.placeOf(a), context.placeOf(b));
      case "issued": {
        const aIssue = context.issues.get(a.id);
        const bIssue = context.issues.get(b.id);
        return compareMissingLast(
          aIssue?.date,
          bIssue?.date,
          (x, y) => (x < y ? -1 : x > y ? 1 : 0),
          descending,
        );
      }
    }
  };
  return [...boards].sort((a, b) => compare(a, b) || tieBreak(a, b));
}

/** How a date is put in a card: today, yesterday, a day this year, or a day in another year. */
export type ShortDate =
  | { readonly kind: "today" }
  | { readonly kind: "yesterday" }
  | { readonly kind: "this-year" }
  | { readonly kind: "other-year" };

/**
 * Which short form a moment takes, by the calendar of the device: "Today", "Yesterday",
 * "11 Dec", or "11 Dec 2025". The words are put together by the screen, which owns the
 * formatters (made on first use, D-025).
 */
export function shortDateKind(time: number, now: number): ShortDate {
  const then = new Date(time);
  const today = new Date(now);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(then, today)) return { kind: "today" };
  // The day before today; the Date constructor rolls day 0 back into the month before.
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (sameDay(then, yesterday)) return { kind: "yesterday" };
  return then.getFullYear() === today.getFullYear()
    ? { kind: "this-year" }
    : { kind: "other-year" };
}

/** A piece of text and whether it is part of a match. */
export interface TextPart {
  readonly text: string;
  readonly match: boolean;
}

/**
 * Splits `text` into the parts that match any of `terms` (case-insensitive) and the parts
 * between, so the screen can highlight what a search found (SRCH-1). Overlapping and touching
 * matches are joined.
 */
export function highlightParts(text: string, terms: readonly string[]): TextPart[] {
  const lower = text.toLowerCase();
  const ranges: [number, number][] = [];
  for (const term of terms) {
    if (term === "") continue;
    const needle = term.toLowerCase();
    for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, at + 1)) {
      ranges.push([at, at + needle.length]);
    }
  }
  if (ranges.length === 0) return text === "" ? [] : [{ text, match: false }];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  const parts: TextPart[] = [];
  let at = 0;
  for (const [start, end] of merged) {
    if (start > at) parts.push({ text: text.slice(at, start), match: false });
    parts.push({ text: text.slice(start, end), match: true });
    at = end;
  }
  if (at < text.length) parts.push({ text: text.slice(at), match: false });
  return parts;
}

/** Keeps a pane width inside its limits; anything that is not a number gives the default. */
export function clampPaneWidth(
  width: unknown,
  limits: { readonly min: number; readonly max: number; readonly initial: number },
): number {
  if (typeof width !== "number" || !Number.isFinite(width)) return limits.initial;
  return Math.round(Math.min(limits.max, Math.max(limits.min, width)));
}
