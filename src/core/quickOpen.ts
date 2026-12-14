import { QUICK_OPEN_MAX_RESULTS } from "./limits";
import type { BoardRecord } from "./model";
import type { SearchField } from "./search";
import { searchBoards, searchTerms } from "./search";

/**
 * Quick open (TREE-14, REDESIGN.md §4.2): jump to any board by its number or title, or by what
 * is written on its canvas. Pure: the caller passes the boards that are not in the Trash, most
 * recently opened first, as `boards.listRecent()` gives them.
 */

export interface QuickOpenEntry {
  readonly board: BoardRecord;
  /** Where the words were found; empty for the recent list. */
  readonly matched: readonly SearchField[];
  /** Canvas text around the first word found there, or null. */
  readonly snippet: string | null;
}

/** How closely a board's number answers the whole query: exact, then the start, then not. */
function numberRank(board: BoardRecord, query: string): number {
  const number = (board.number ?? "").toLowerCase();
  if (number === "") return 2;
  if (number === query) return 0;
  return number.startsWith(query) ? 1 : 2;
}

/**
 * The boards to offer for `query`. With no words, the recently opened boards, without the one
 * that is open (it is where the person already is), so Enter goes back to the previous board.
 * With words, every board that has all of them in its number, title or canvas text: a board
 * whose number is the query, or starts with it, first; then the order of search (SRCH-1), which
 * puts number and title matches before canvas text and the recently opened first. The open
 * board is among them, as a search should find everything.
 */
export function quickOpenList(
  boards: readonly BoardRecord[],
  query: string,
  currentBoardId: string | null,
): QuickOpenEntry[] {
  if (searchTerms(query).length === 0) {
    return boards
      .filter((board) => board.id !== currentBoardId)
      .slice(0, QUICK_OPEN_MAX_RESULTS)
      .map((board) => ({ board, matched: [], snippet: null }));
  }
  const whole = query.trim().toLowerCase();
  const hits = searchBoards(boards, query).map((hit, order) => ({ hit, order }));
  hits.sort(
    (a, b) => numberRank(a.hit.board, whole) - numberRank(b.hit.board, whole) || a.order - b.order,
  );
  return hits.slice(0, QUICK_OPEN_MAX_RESULTS).map(({ hit }) => hit);
}

/** The next row to highlight when an arrow key is pressed, wrapping at both ends. */
export function moveActive(active: number, count: number, step: 1 | -1): number {
  if (count === 0) return -1;
  if (active < 0) return step === 1 ? 0 : count - 1;
  return (active + step + count) % count;
}
