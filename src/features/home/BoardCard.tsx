import type { MouseEvent } from "react";
import { Suspense } from "react";
import { Link } from "wouter";
import type { CollectionSortKey, LatestIssue } from "@/core/collection";
import { issueState } from "@/core/collection";
import type { BoardRecord } from "@/core/model";
import type { SearchField } from "@/core/search";
import { boardDisplayName } from "@/core/tree";
import { sendExplorerCommand } from "@/features/explorer";
import { Highlight } from "@/features/search";
import { BoardThumbnail } from "@/features/thumbnails";
import type { Storage } from "@/storage";
import { Icon } from "@/ui/icons";
import { Chip } from "@/ui/kit/Chip";
import { fullDate, issueDate, shortDate } from "./homeState";

/** What a card or a register row shows of one board. */
export interface BoardEntry {
  readonly board: BoardRecord;
  /** Where the board is, in words: "Plant / Area 1". */
  readonly place: string;
  readonly issue: LatestIssue | undefined;
  /** Set when the board was found by a search. */
  readonly matched?: readonly SearchField[];
  readonly snippet?: string | null;
}

/** The chip beside a board: its latest issue, or that it has changed since. */
export function IssueChip({
  board,
  issue,
  testId,
}: {
  readonly board: BoardRecord;
  readonly issue: LatestIssue | undefined;
  readonly testId: string;
}) {
  const state = issueState(board, issue);
  if (state === "never" || !issue) return null;
  return state === "issued" ? (
    <Chip testId={testId}>Rev {issue.label}</Chip>
  ) : (
    <Chip tone="attention" testId={testId}>
      Draft · since Rev {issue.label}
    </Chip>
  );
}

/** "Opened Today", with the full moment for the tooltip and screen readers. */
export function BoardDate({
  board,
  sortKey,
  testId,
}: {
  readonly board: BoardRecord;
  readonly sortKey: CollectionSortKey;
  readonly testId?: string;
}) {
  const changed = sortKey === "changed";
  const time = changed ? board.updatedAt : board.lastOpenedAt;
  const verb = changed ? "Changed" : "Opened";
  const whole = fullDate(time);
  return (
    <time
      className="tb-card__date"
      dateTime={new Date(time).toISOString()}
      title={`${verb} ${whole}`}
      data-testid={testId}
    >
      {verb} {shortDate(time)}
      <span className="tb-visually-hidden">, {whole}</span>
    </time>
  );
}

/** Opens the Explorer's own menu for a board, from a card or a register row (TREE-7). */
export function openBoardMenu(event: MouseEvent<HTMLButtonElement>, boardId: string): void {
  event.preventDefault();
  event.stopPropagation();
  sendExplorerCommand({
    type: "menu",
    item: { kind: "board", id: boardId },
    anchor: event.currentTarget,
  });
}

/**
 * A board as a card (UI-18): its picture, number and title, where it is, its issue chip and a
 * short date. The "…" button opens the same menu as the board's row in the Explorer.
 */
export function BoardCard({
  entry,
  storage,
  terms,
  sortKey,
  showPlace,
}: {
  readonly entry: BoardEntry;
  readonly storage: Storage;
  readonly terms: readonly string[];
  readonly sortKey: CollectionSortKey;
  readonly showPlace: boolean;
}) {
  const { board, place, issue, matched, snippet } = entry;
  const name = boardDisplayName(board);
  return (
    <li className="tb-card" data-testid="board-card" data-id={board.id} data-name={name}>
      <Link
        href={`/b/${board.id}`}
        className="tb-card__link"
        data-testid={matched ? "search-hit" : "board-link"}
        data-matched={matched?.join(" ")}
      >
        <Suspense fallback={<span className="tb-thumb" />}>
          <BoardThumbnail storage={storage} board={board} testId="card-thumb" />
        </Suspense>
        <span className="tb-card__body">
          <span className="tb-card__name">
            {board.number ? (
              <span className="tb-card__number">
                <Highlight text={board.number} terms={terms} />
              </span>
            ) : null}
            <span className="tb-card__title">
              <Highlight text={board.title} terms={terms} />
            </span>
          </span>
          {showPlace ? (
            <span className="tb-card__place" data-testid="card-place">
              {place}
            </span>
          ) : null}
          {snippet ? (
            <span className="tb-card__snippet" data-testid="search-snippet">
              <span className="tb-card__snippet-label">In drawing:</span>{" "}
              <Highlight text={snippet} terms={terms} />
            </span>
          ) : null}
          <span className="tb-card__meta">
            <IssueChip board={board} issue={issue} testId="card-chip" />
            <BoardDate board={board} sortKey={sortKey} testId="card-date" />
          </span>
        </span>
      </Link>
      <button
        type="button"
        className="tb-card__actions"
        data-testid="card-actions"
        aria-label={`Actions for ${name}`}
        aria-haspopup="menu"
        onClick={(event) => openBoardMenu(event, board.id)}
      >
        <Icon name="more" />
      </button>
    </li>
  );
}

/** The register's date of issue for a board, or nothing. */
export function issueDateText(issue: LatestIssue | undefined): string {
  return issue ? issueDate(issue.date) : "";
}
