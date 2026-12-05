import { SEARCH_MAX_RESULTS, SEARCH_SNIPPET_CHARS } from "./limits";
import type { BoardRecord } from "./model";

/**
 * Search (SRCH-1, ARCHITECTURE §5.2): a case-insensitive scan over board titles, document
 * numbers and the text written on the canvas of current drafts. Revisions are not searched, and
 * the caller passes only boards that are not in the Trash.
 */

export type SearchField = "title" | "number" | "text";

export interface SearchHit {
  readonly board: BoardRecord;
  /** Where the words were found. */
  readonly matched: readonly SearchField[];
  /** A piece of the canvas text around the first word found there, or null. */
  readonly snippet: string | null;
}

function fold(text: string): string {
  return text.toLowerCase();
}

/** The words of a query. A board must contain every one of them, in any of its fields. */
export function searchTerms(query: string): string[] {
  return fold(query)
    .split(/\s+/)
    .filter((term) => term !== "");
}

function snippetAround(text: string, at: number, length: number): string {
  const start = Math.max(0, at - Math.floor((SEARCH_SNIPPET_CHARS - length) / 2));
  const end = Math.min(text.length, start + SEARCH_SNIPPET_CHARS);
  const piece = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${piece}${end < text.length ? "…" : ""}`;
}

/**
 * The boards that contain every word of `query`, best first: boards found by title or number
 * before boards found only by their canvas text, and within that the most recently opened
 * first. A blank query finds nothing.
 */
export function searchBoards(boards: readonly BoardRecord[], query: string): SearchHit[] {
  const terms = searchTerms(query);
  if (terms.length === 0) return [];

  const hits: SearchHit[] = [];
  for (const board of boards) {
    const title = fold(board.title);
    const number = fold(board.number ?? "");
    // `searchText` is stored lower-cased; folding it again costs little and assumes nothing.
    const text = fold(board.searchText);
    const matched = new Set<SearchField>();
    let textAt = -1;
    let textTerm = "";
    let all = true;
    for (const term of terms) {
      const inTitle = title.includes(term);
      const inNumber = number.includes(term);
      const at = text.indexOf(term);
      if (!inTitle && !inNumber && at < 0) {
        all = false;
        break;
      }
      if (inTitle) matched.add("title");
      if (inNumber) matched.add("number");
      if (at >= 0) {
        matched.add("text");
        if (textAt < 0) {
          textAt = at;
          textTerm = term;
        }
      }
    }
    if (!all) continue;
    hits.push({
      board,
      matched: (["title", "number", "text"] as const).filter((field) => matched.has(field)),
      snippet: textAt < 0 ? null : snippetAround(board.searchText, textAt, textTerm.length),
    });
  }

  const byName = (hit: SearchHit) => (hit.matched.some((field) => field !== "text") ? 0 : 1);
  hits.sort((a, b) => byName(a) - byName(b) || b.board.lastOpenedAt - a.board.lastOpenedAt);
  return hits.slice(0, SEARCH_MAX_RESULTS);
}
