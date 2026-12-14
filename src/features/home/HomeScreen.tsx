import "./HomeScreen.css";
import type { ChangeEvent } from "react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useLocation } from "wouter";
import type { ItemRef } from "@/core/explorer/items";
import { RECENT_BOARDS_SHOWN } from "@/core/limits";
import { searchBoards } from "@/core/search";
import { boardDisplayName, locationPath } from "@/core/tree";
import { BackupHost, BackupStatus, startExport } from "@/features/backup";
import { Explorer } from "@/features/explorer";
import { SearchResults } from "@/features/search";
import { ThumbnailBackfill } from "@/features/thumbnails";
import { openAbout } from "@/ui/appEvents";
import { feedbackHref, openFeedback } from "@/ui/feedback";
import { SearchIcon, TrashIcon } from "@/ui/icons";
import { INSTALL_OFFER_EVENT, install, installOffer } from "@/ui/install";
import { StorageProblem } from "@/ui/StorageProblem";
import { openFilesAndShow } from "./openFiles";
import { useLibrary } from "./useLibrary";

export interface HomeScreenProps {
  /** Creates a blank board in Unfiled and opens it (HOME-2). */
  readonly onQuickSketch: () => void;
}

// Made on first use: building a date formatter takes the browser several milliseconds, which a
// start that goes straight to the canvas should not pay (PERF-1).
let dateFormat: Intl.DateTimeFormat | undefined;
function formatDate(time: number): string {
  dateFormat ??= new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
  return dateFormat.format(time);
}

function subscribeToInstallOffer(onChange: () => void): () => void {
  window.addEventListener(INSTALL_OFFER_EVENT, onChange);
  return () => window.removeEventListener(INSTALL_OFFER_EVENT, onChange);
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/**
 * The home screen (HOME-1): a prominent Quick sketch, the boards opened most recently, the
 * Explorer (REDESIGN.md §6), and one search box over everything. Projects, folders and boards
 * are created, renamed, moved and deleted in the Explorer; everything deleted goes to the Trash.
 *
 * On the very first launch there is nothing to list, so the app goes straight to a blank canvas
 * instead (HOME-3).
 */
export function HomeScreen({ onQuickSketch }: HomeScreenProps) {
  const [, navigate] = useLocation();
  // Chrome and Edge offer to install the app; the offer is kept for this button (PRV-2).
  const canInstall = useSyncExternalStore(subscribeToInstallOffer, installOffer) !== null;
  const { state, reload, collapsed, setCollapsed } = useLibrary((boardId) =>
    navigate(`/b/${boardId}`, { replace: true }),
  );
  const [query, setQuery] = useState("");
  const filePicker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = "Triya Board";
  }, []);

  const library = state.status === "ready" ? state.library : undefined;

  const hits = useMemo(
    () => (library && query.trim() !== "" ? searchBoards(library.boards, query) : []),
    [library, query],
  );

  if (state.status === "loading") {
    // Nothing is drawn while storage is read: on a first launch the canvas replaces this at once.
    return <main className="tb-home" aria-busy="true" />;
  }
  if (state.status === "failed" || !library) {
    return <StorageProblem error={state.status === "failed" ? state.error : undefined} />;
  }

  const { storage } = library;
  const placeName = (projectId: string, folderId: string | null) =>
    locationPath(library.projects, library.folders, projectId, folderId);

  const exportItem = (item: ItemRef, name: string) => {
    if (item.kind === "board") startExport({ kind: "board", boardId: item.id }, name);
    else if (item.kind === "folder") startExport({ kind: "folder", folderId: item.id }, name);
    else startExport({ kind: "project", projectId: item.id }, name);
  };

  const pickFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // Cleared, so that choosing the same file again is a change again.
    event.target.value = "";
    void openFilesAndShow(files, navigate).then(reload);
  };

  const feedback = feedbackHref();
  const searching = query.trim() !== "";

  return (
    <main className="tb-home" data-testid="home">
      <header className="tb-home__header">
        <h1>Triya Board</h1>
        <div className="tb-home__actions">
          <BackupStatus />
          <Link href="/trash" className="tb-button tb-home__icon-button" data-testid="open-trash">
            <TrashIcon />
            Trash
            {library.trashCount > 0 ? (
              <span className="tb-home__count" data-testid="trash-count">
                {library.trashCount}
              </span>
            ) : null}
          </Link>
          <button
            type="button"
            className="tb-button"
            data-testid="open-file"
            onClick={() => filePicker.current?.click()}
          >
            Open file…
          </button>
          <input
            ref={filePicker}
            type="file"
            multiple
            hidden
            data-testid="open-file-input"
            aria-label="Open an Excalidraw file"
            onChange={pickFiles}
          />
          <button
            type="button"
            className="tb-button tb-button--primary tb-home__quick"
            data-testid="quick-sketch"
            aria-keyshortcuts="Alt+N"
            onClick={onQuickSketch}
          >
            Quick sketch
            <kbd className="tb-home__shortcut">Alt+N</kbd>
          </button>
        </div>
      </header>

      <search className="tb-home__search">
        <SearchIcon />
        <input
          type="search"
          className="tb-home__search-input"
          data-testid="search-input"
          aria-label="Search boards"
          placeholder="Search titles, numbers and text on boards"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {searching ? (
          <button
            type="button"
            className="tb-button tb-button--quiet"
            data-testid="search-clear"
            onClick={() => setQuery("")}
          >
            Clear
          </button>
        ) : null}
      </search>

      {searching ? (
        <section aria-labelledby="tb-home-results">
          <h2 id="tb-home-results">{plural(hits.length, "board")} found</h2>
          <SearchResults
            query={query}
            hits={hits}
            placeOf={({ board }) => placeName(board.projectId, board.folderId)}
          />
        </section>
      ) : (
        <>
          <section aria-labelledby="tb-home-recent">
            <h2 id="tb-home-recent">Recent</h2>
            {library.recent.length === 0 ? (
              <p className="tb-home__empty">No boards yet. Start with a quick sketch.</p>
            ) : (
              <ul className="tb-home__boards" data-testid="board-list">
                {library.recent.slice(0, RECENT_BOARDS_SHOWN).map((board) => (
                  <li key={board.id}>
                    <Link
                      href={`/b/${board.id}`}
                      className="tb-home__board"
                      data-testid="board-link"
                    >
                      <span className="tb-home__board-title">{boardDisplayName(board)}</span>
                      <span className="tb-home__board-meta">
                        {placeName(board.projectId, board.folderId)} · Opened{" "}
                        {formatDate(board.lastOpenedAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="tb-home-projects">
            <h2 id="tb-home-projects">Projects</h2>
            <Explorer
              data={library}
              collapsed={collapsed}
              setCollapsed={setCollapsed}
              reload={reload}
              onOpenBoard={(boardId) => navigate(`/b/${boardId}`)}
              onExport={exportItem}
            />
          </section>
        </>
      )}

      <footer className="tb-home__footer">
        <button
          type="button"
          className="tb-button tb-button--quiet"
          data-testid="home-about"
          onClick={openAbout}
        >
          About Triya Board
        </button>
        {canInstall ? (
          <button
            type="button"
            className="tb-button tb-button--quiet"
            data-testid="home-install"
            onClick={() => void install()}
          >
            Install app
          </button>
        ) : null}
        {feedback === null ? null : (
          <button
            type="button"
            className="tb-button tb-button--quiet"
            data-testid="home-feedback"
            onClick={() => openFeedback(feedback)}
          >
            Send feedback
          </button>
        )}
      </footer>

      <BackupHost storage={storage} refreshKey={library} />
      <ThumbnailBackfill storage={storage} />
    </main>
  );
}
