import "./collection.css";
import type { MouseEvent } from "react";
import { useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import type { CollectionPlace, CollectionSortKey, QuickFilter } from "@/core/collection";
import {
  boardsInPlace,
  COLLECTION_SORTS,
  filterBoards,
  issueState,
  nextSort,
  QUICK_FILTERS,
  sortBoards,
} from "@/core/collection";
import { RECENT_BOARDS_SHOWN } from "@/core/limits";
import type { BoardRecord, FolderRecord } from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import type { SearchHit } from "@/core/search";
import { boardDisplayName, locationPath } from "@/core/tree";
import { sendExplorerCommand } from "@/features/explorer";
import { Highlight } from "@/features/search";
import { Icon } from "@/ui/icons";
import { Button } from "@/ui/kit/Button";
import { EmptyState } from "@/ui/kit/EmptyState";
import { Menu } from "@/ui/kit/Menu";
import { Segmented } from "@/ui/kit/RadioGroup";
import type { BoardEntry } from "./BoardCard";
import { BoardCard, BoardDate, IssueChip, issueDateText, openBoardMenu } from "./BoardCard";
import type { HomeViewState } from "./homeState";
import type { Library } from "./useLibrary";

export interface CollectionProps {
  readonly library: Library;
  readonly state: HomeViewState;
  readonly onState: (next: HomeViewState) => void;
  /** The search's words; empty when nothing is searched. */
  readonly terms: readonly string[];
  /** What the search found, or null when nothing is searched. */
  readonly hits: readonly SearchHit[] | null;
  readonly query: string;
  readonly onQuickSketch: () => void;
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** The folders from the project down to `folderId`, top first. */
function folderChain(folders: readonly FolderRecord[], folderId: string): FolderRecord[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const chain: FolderRecord[] = [];
  const seen = new Set<string>();
  for (let id: string | null = folderId; id !== null && !seen.has(id); ) {
    seen.add(id);
    const folder = byId.get(id);
    if (!folder) break;
    chain.unshift(folder);
    id = folder.parentId;
  }
  return chain;
}

const FILTER_WORDS: Record<Exclude<QuickFilter, "all">, string> = {
  issued: "issued and unchanged since",
  draft: "changed since their latest issue",
  never: "never issued",
};

/**
 * Home's main pane (UI-18): one collection of boards, seen as Recent, All boards, a project or
 * folder, or what a search found. A breadcrumb says which; quick filters, an order and the
 * choice of cards or the register apply to all of them.
 */
export function Collection({
  library,
  state,
  onState,
  terms,
  hits,
  query,
  onQuickSketch,
}: CollectionProps) {
  const { place, view, sort, filter } = state;
  const [sortMenu, setSortMenu] = useState(false);
  const sortButton = useRef<HTMLButtonElement>(null);
  const searching = hits !== null;

  const placeOf = useMemo(() => {
    const cache = new Map<string, string>();
    return (board: BoardRecord) => {
      const key = `${board.projectId}/${board.folderId ?? ""}`;
      let path = cache.get(key);
      if (path === undefined) {
        path = locationPath(library.projects, library.folders, board.projectId, board.folderId);
        cache.set(key, path);
      }
      return path;
    };
  }, [library]);

  /** Everything in the place (or found), before the quick filter. */
  const all = useMemo((): BoardEntry[] => {
    if (hits !== null) {
      return hits.map((hit) => ({
        board: hit.board,
        place: placeOf(hit.board),
        issue: library.issues.get(hit.board.id),
        matched: hit.matched,
        snippet: hit.snippet,
      }));
    }
    return boardsInPlace(place, library.boards, library.folders, RECENT_BOARDS_SHOWN).map(
      (board) => ({ board, place: placeOf(board), issue: library.issues.get(board.id) }),
    );
  }, [hits, place, library, placeOf]);

  const shown = useMemo((): BoardEntry[] => {
    const byId = new Map(all.map((entry) => [entry.board.id, entry]));
    const kept = filterBoards(
      all.map((entry) => entry.board),
      filter,
      library.issues,
    );
    const sorted = sortBoards(kept, sort, { issues: library.issues, placeOf });
    const entries = sorted.flatMap((board) => {
      const entry = byId.get(board.id);
      return entry ? [entry] : [];
    });
    if (!searching) return entries;
    // What a search found by title or number comes before what it found only in drawings.
    const rank = (entry: BoardEntry) => (entry.matched?.some((field) => field !== "text") ? 0 : 1);
    return entries
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => rank(a.entry) - rank(b.entry) || a.index - b.index)
      .map(({ entry }) => entry);
  }, [all, filter, sort, library.issues, placeOf, searching]);

  const set = (patch: Partial<HomeViewState>) => onState({ ...state, ...patch });
  const goTo = (next: CollectionPlace) => {
    set({ place: next, filter: "all" });
    sendExplorerCommand({
      type: "select",
      item:
        next.kind === "project" || next.kind === "folder" ? { kind: next.kind, id: next.id } : null,
    });
  };

  // ---- Where we are ----
  let crumbs: { readonly label: string; readonly place: CollectionPlace }[] = [];
  let heading: string;
  if (searching) {
    heading = `${plural(shown.length, "board")} found`;
  } else if (place.kind === "recent") {
    heading = "Recent";
  } else if (place.kind === "all") {
    heading = "All boards";
  } else {
    const projectId =
      place.kind === "project"
        ? place.id
        : (library.folders.find((folder) => folder.id === place.id)?.projectId ??
          UNFILED_PROJECT_ID);
    const project = library.projects.find((candidate) => candidate.id === projectId);
    crumbs = [
      { label: project?.name ?? "Unfiled", place: { kind: "project", id: projectId } },
      ...(place.kind === "folder" ? folderChain(library.folders, place.id) : []).map((folder) => ({
        label: folder.name,
        place: { kind: "folder", id: folder.id } as const,
      })),
    ];
    heading = crumbs[crumbs.length - 1]?.label ?? "";
  }
  const showPlace = searching || place.kind === "recent" || place.kind === "all";
  const placeRef =
    place.kind === "project"
      ? { projectId: place.id, folderId: null }
      : place.kind === "folder"
        ? {
            projectId:
              library.folders.find((folder) => folder.id === place.id)?.projectId ??
              UNFILED_PROJECT_ID,
            folderId: place.id,
          }
        : null;

  const sortName = COLLECTION_SORTS.find((choice) => choice.key === sort.key)?.name ?? "";

  // ---- What is shown when there is little or nothing ----
  const body = () => {
    if (searching && all.length === 0) {
      return (
        <p className="tb-collection__none" data-testid="search-empty">
          No board has “{query.trim()}” in its title, its number or its drawing.
        </p>
      );
    }
    if (!searching && all.length === 0) {
      if (placeRef) {
        return (
          <EmptyState
            icon="folder"
            title={`Nothing in ${heading} yet`}
            testId="empty-place"
            actions={
              <>
                <Button
                  variant="primary"
                  icon="new-board"
                  data-testid="empty-new-board"
                  onClick={() =>
                    sendExplorerCommand({ type: "new", kind: "board", place: placeRef })
                  }
                >
                  New board
                </Button>
                <Button
                  icon="new-folder"
                  data-testid="empty-new-folder"
                  onClick={() =>
                    sendExplorerCommand({ type: "new", kind: "folder", place: placeRef })
                  }
                >
                  New folder
                </Button>
              </>
            }
          >
            Make a board here, with the project's next free number, or a folder to sort boards into.
            Boards can also be moved here from their menu.
          </EmptyState>
        );
      }
      return (
        <EmptyState
          icon="board"
          title="No boards yet"
          testId="empty-boards"
          actions={
            <Button variant="primary" icon="new-board" onClick={onQuickSketch}>
              Quick sketch
            </Button>
          }
        >
          Start a quick sketch, or make a project in the Explorer for boards with numbers.
        </EmptyState>
      );
    }
    if (shown.length === 0 && filter !== "all") {
      return (
        <EmptyState
          icon="filter"
          title={`No boards here are ${FILTER_WORDS[filter]}`}
          testId="empty-filter"
          actions={
            <Button data-testid="filter-show-all" onClick={() => set({ filter: "all" })}>
              Show all
            </Button>
          }
        />
      );
    }
    if (view === "list") return register();
    const single =
      !searching &&
      (place.kind === "recent" || place.kind === "all") &&
      library.boards.length === 1 &&
      shown[0];
    return (
      <div className={single ? "tb-collection__single" : undefined}>
        <ul className="tb-collection__grid" data-testid="board-grid">
          {shown.map((entry) => (
            <BoardCard
              key={entry.board.id}
              entry={entry}
              storage={library.storage}
              terms={terms}
              sortKey={sort.key}
              showPlace={showPlace}
            />
          ))}
        </ul>
        {single ? (
          <div className="tb-collection__continue">
            <p>Pick up where you left off.</p>
            <ContinueButton boardId={single.board.id} />
          </div>
        ) : null}
      </div>
    );
  };

  // ---- The drawing register ----
  const columns: { readonly key: CollectionSortKey | null; readonly name: string }[] = [
    { key: "number", name: "Number" },
    { key: "title", name: "Title" },
    { key: "place", name: "Project" },
    { key: "issued", name: "Latest issue" },
    { key: null, name: "State" },
    {
      key: sort.key === "changed" ? "changed" : "opened",
      name: sort.key === "changed" ? "Last changed" : "Last opened",
    },
  ];
  const register = () => (
    <div className="tb-register__scroll">
      <table className="tb-register" data-testid="board-register">
        <thead>
          <tr>
            {columns.map((column) => {
              const { key } = column;
              if (key === null) {
                return (
                  <th key={column.name} scope="col">
                    <span className="tb-register__plain">{column.name}</span>
                  </th>
                );
              }
              const active = sort.key === key;
              return (
                <th
                  key={column.name}
                  scope="col"
                  aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}
                >
                  <button
                    type="button"
                    className="tb-register__sort"
                    data-testid={`column-${key}`}
                    data-active={active || undefined}
                    onClick={() => set({ sort: nextSort(sort, key) })}
                  >
                    {column.name}
                    {active ? (
                      <span className="tb-register__arrow" aria-hidden="true">
                        {sort.descending ? "↓" : "↑"}
                      </span>
                    ) : null}
                  </button>
                </th>
              );
            })}
            <th scope="col">
              <span className="tb-visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((entry) => (
            <RegisterRow key={entry.board.id} entry={entry} terms={terms} sortKey={sort.key} />
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <section
      className="tb-collection"
      aria-labelledby="tb-collection-heading"
      data-testid="collection"
    >
      <div className="tb-collection__head">
        {crumbs.length > 1 ? (
          <nav
            className="tb-collection__crumbs"
            aria-label="Where these boards are"
            data-testid="breadcrumb"
          >
            <ol>
              {crumbs.slice(0, -1).map((crumb) => (
                <li
                  key={
                    crumb.place.kind === "project" || crumb.place.kind === "folder"
                      ? crumb.place.id
                      : crumb.label
                  }
                >
                  <button
                    type="button"
                    className="tb-collection__crumb"
                    data-testid="crumb"
                    onClick={() => goTo(crumb.place)}
                  >
                    {crumb.label}
                  </button>
                  <Icon name="chevron" />
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <h2
          id="tb-collection-heading"
          className="tb-collection__heading"
          data-testid="collection-heading"
        >
          {searching ? <span data-testid="search-count">{heading}</span> : heading}
          {searching ? (
            <span className="tb-collection__sub"> for “{query.trim()}”</span>
          ) : (
            <span className="tb-collection__count" data-testid="collection-count">
              {plural(all.length, "board")}
            </span>
          )}
        </h2>
      </div>

      {all.length > 0 ? (
        <div className="tb-collection__tools" role="toolbar" aria-label="How boards are shown">
          <Segmented
            label="Show"
            hideLabel
            testId="quick-filters"
            options={QUICK_FILTERS.map((choice) => ({ value: choice.filter, label: choice.name }))}
            value={filter}
            onChange={(next) => set({ filter: next })}
          />
          <span className="tb-collection__right">
            <button
              ref={sortButton}
              type="button"
              className="tb-button tb-button--quiet"
              data-testid="sort-button"
              aria-haspopup="menu"
              onClick={() => setSortMenu(true)}
            >
              <Icon name="sort" />
              <span>
                {sortName} {sort.descending ? "↓" : "↑"}
              </span>
            </button>
            <Segmented
              label="View"
              hideLabel
              testId="view-switch"
              options={[
                { value: "grid", label: "Grid", icon: "grid-view" },
                { value: "list", label: "List", icon: "list-view" },
              ]}
              value={view}
              onChange={(next) => set({ view: next })}
            />
          </span>
        </div>
      ) : null}

      {body()}

      {sortMenu ? (
        <Menu
          anchor={sortButton}
          label="Order"
          align="end"
          testId="sort-menu"
          onClose={() => setSortMenu(false)}
          groups={[
            {
              label: "Order by",
              items: COLLECTION_SORTS.map((choice) => ({
                id: `sort-${choice.key}`,
                label: choice.name,
                icon: choice.key === sort.key ? ("check" as const) : undefined,
                onSelect: () => set({ sort: nextSort(sort, choice.key) }),
              })),
            },
            {
              label: "Direction",
              items: [
                {
                  id: "sort-ascending",
                  label: "Ascending",
                  icon: sort.descending ? undefined : ("check" as const),
                  onSelect: () => set({ sort: { key: sort.key, descending: false } }),
                },
                {
                  id: "sort-descending",
                  label: "Descending",
                  icon: sort.descending ? ("check" as const) : undefined,
                  onSelect: () => set({ sort: { key: sort.key, descending: true } }),
                },
              ],
            },
          ]}
        />
      ) : null}
    </section>
  );
}

/** "Continue drawing": the one board there is, opened. */
function ContinueButton({ boardId }: { readonly boardId: string }) {
  const [, navigate] = useLocation();
  return (
    <Button
      variant="primary"
      icon="board"
      data-testid="continue-drawing"
      onClick={() => navigate(`/b/${boardId}`)}
    >
      Continue drawing
    </Button>
  );
}

/** A board as a line of the drawing register. The whole row opens it, by mouse or by finger. */
function RegisterRow({
  entry,
  terms,
  sortKey,
}: {
  readonly entry: BoardEntry;
  readonly terms: readonly string[];
  readonly sortKey: CollectionSortKey;
}) {
  const [, navigate] = useLocation();
  const { board, place, issue, matched, snippet } = entry;
  const state = issueState(board, issue);
  const open = (event: MouseEvent) => {
    // The link and the "…" button do their own thing.
    if ((event.target as HTMLElement).closest("a, button")) return;
    navigate(`/b/${board.id}`);
  };
  return (
    <tr
      className="tb-register__row"
      data-testid="register-row"
      data-id={board.id}
      data-name={boardDisplayName(board)}
      onClick={open}
    >
      <td className="tb-register__number" data-testid="register-number">
        {board.number ? <Highlight text={board.number} terms={terms} /> : null}
      </td>
      <td className="tb-register__title">
        <a
          href={`/b/${board.id}`}
          data-testid={matched ? "search-hit" : "board-link"}
          data-matched={matched?.join(" ")}
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
            event.preventDefault();
            navigate(`/b/${board.id}`);
          }}
        >
          <Highlight text={board.title} terms={terms} />
        </a>
        {snippet ? (
          <span className="tb-register__snippet" data-testid="search-snippet">
            In drawing: <Highlight text={snippet} terms={terms} />
          </span>
        ) : null}
      </td>
      <td className="tb-register__place" data-testid="register-place">
        {place}
      </td>
      <td className="tb-register__issue" data-testid="register-issue">
        {issue ? (
          <>
            <span className="tb-register__rev">Rev {issue.label}</span>
            <span className="tb-register__muted">{issueDateText(issue)}</span>
          </>
        ) : (
          <span className="tb-register__muted">—</span>
        )}
      </td>
      <td className="tb-register__state" data-testid="register-state" data-state={state}>
        {state === "never" ? (
          <span className="tb-register__muted">Never issued</span>
        ) : (
          <IssueChip board={board} issue={issue} testId="register-chip" />
        )}
      </td>
      <td className="tb-register__opened">
        <BoardDate board={board} sortKey={sortKey === "changed" ? "changed" : "opened"} />
      </td>
      <td className="tb-register__actions">
        <button
          type="button"
          className="tb-icon-button"
          data-testid="card-actions"
          aria-label={`Actions for ${boardDisplayName(board)}`}
          aria-haspopup="menu"
          onClick={(event) => openBoardMenu(event, board.id)}
        >
          <Icon name="more" />
        </button>
      </td>
    </tr>
  );
}
