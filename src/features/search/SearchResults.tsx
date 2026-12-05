import "./SearchResults.css";
import { Link } from "wouter";
import type { SearchHit } from "@/core/search";

export interface SearchResultsProps {
  readonly query: string;
  readonly hits: readonly SearchHit[];
  /** Where a board is, in words: "Pump Station / Sketches". */
  readonly placeOf: (hit: SearchHit) => string;
}

/**
 * What a search found (SRCH-1): boards by title, by document number and by text written on the
 * canvas, across all projects. Boards in the Trash are not searched.
 */
export function SearchResults({ query, hits, placeOf }: SearchResultsProps) {
  if (hits.length === 0) {
    return (
      <p className="tb-search__empty" data-testid="search-empty">
        No board has “{query.trim()}” in its title, its number or its drawing.
      </p>
    );
  }
  return (
    <ul className="tb-search__results" data-testid="search-results">
      {hits.map(({ board, matched, snippet }) => (
        <li key={board.id}>
          <Link
            href={`/b/${board.id}`}
            className="tb-search__hit"
            data-testid="search-hit"
            data-matched={matched.join(" ")}
          >
            <span className="tb-search__title">
              {board.number ? <span className="tb-search__number">{board.number}</span> : null}
              {board.title}
            </span>
            <span className="tb-search__place">{placeOf({ board, matched, snippet })}</span>
            {snippet !== null ? (
              <span className="tb-search__snippet" data-testid="search-snippet">
                On the canvas: {snippet}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
