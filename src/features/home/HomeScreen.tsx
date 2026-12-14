import "./HomeScreen.css";
import type { ChangeEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useLocation } from "wouter";
import { RECENT_BOARDS_SHOWN, TRASH_RETENTION_DAYS } from "@/core/limits";
import type { BoardRecord, FolderRecord, ProjectRecord } from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import type { UsedNumber } from "@/core/numbering";
import { numberClashes, suggestNextNumber } from "@/core/numbering";
import { searchBoards } from "@/core/search";
import type { TreeRow } from "@/core/tree";
import {
  boardDisplayName,
  buildTreeRows,
  folderSubtree,
  locationPath,
  moveDestinations,
} from "@/core/tree";
import { BackupHost, BackupStatus, startExport } from "@/features/backup";
import type { ProjectSettings } from "@/features/projects";
import { MoveDialog, NameDialog, ProjectDialog, ProjectTree } from "@/features/projects";
import { SearchResults } from "@/features/search";
import { ThumbnailBackfill } from "@/features/thumbnails";
import type { Place } from "@/storage";
import type { SheetAction } from "@/ui/ActionSheet";
import { ActionSheet } from "@/ui/ActionSheet";
import { openAbout } from "@/ui/appEvents";
import type { BoardDetails } from "@/ui/BoardDetailsDialog";
import { BoardDetailsDialog } from "@/ui/BoardDetailsDialog";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { feedbackHref, openFeedback } from "@/ui/feedback";
import { SearchIcon, TrashIcon } from "@/ui/icons";
import { INSTALL_OFFER_EVENT, install, installOffer } from "@/ui/install";
import { showNotice } from "@/ui/noticeStore";
import { StorageProblem } from "@/ui/StorageProblem";
import { openFilesAndShow } from "./openFiles";
import type { Library } from "./useLibrary";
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

/** The numbers of a project, read when a dialog needs them (DOC-2, DOC-3). */
interface Numbering {
  readonly used: readonly UsedNumber[];
  readonly suggestion: string | null;
}

/** The one dialog that is open, if any. */
type Open =
  | { readonly kind: "actions"; readonly row: TreeRow }
  | { readonly kind: "new-project" }
  | { readonly kind: "project-settings"; readonly project: ProjectRecord }
  | { readonly kind: "new-folder"; readonly place: Place }
  | { readonly kind: "rename-folder"; readonly folder: FolderRecord }
  | { readonly kind: "new-board"; readonly place: Place; readonly numbering: Numbering }
  | { readonly kind: "board-details"; readonly board: BoardRecord; readonly numbering: Numbering }
  | { readonly kind: "move-board"; readonly board: BoardRecord }
  | { readonly kind: "move-folder"; readonly folder: FolderRecord }
  | { readonly kind: "delete"; readonly row: TreeRow };

function subscribeToInstallOffer(onChange: () => void): () => void {
  window.addEventListener(INSTALL_OFFER_EVENT, onChange);
  return () => window.removeEventListener(INSTALL_OFFER_EVENT, onChange);
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/**
 * The home screen (HOME-1): a prominent Quick sketch, the boards opened most recently, the
 * project tree, and one search box over everything. Projects, folders and boards are created,
 * renamed, moved and deleted from here; everything deleted goes to the Trash.
 *
 * On the very first launch there is nothing to list, so the app goes straight to a blank canvas
 * instead (HOME-3).
 */
export function HomeScreen({ onQuickSketch }: HomeScreenProps) {
  const [, navigate] = useLocation();
  // Chrome and Edge offer to install the app; the offer is kept for this button (PRV-2).
  const canInstall = useSyncExternalStore(subscribeToInstallOffer, installOffer) !== null;
  const { state, reload, collapsed, toggleCollapsed } = useLibrary((boardId) =>
    navigate(`/b/${boardId}`, { replace: true }),
  );
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Open>();
  const filePicker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = "Triya Board";
  }, []);

  const library = state.status === "ready" ? state.library : undefined;

  const rows = useMemo(
    () => (library ? buildTreeRows(library, collapsed) : []),
    [library, collapsed],
  );
  const hits = useMemo(
    () => (library && query.trim() !== "" ? searchBoards(library.boards, query) : []),
    [library, query],
  );

  /** Runs a change, then shows the tree as it is afterwards. A failure is said, not swallowed. */
  const change = useCallback(
    async (what: string, action: () => Promise<unknown>) => {
      setOpen(undefined);
      try {
        await action();
      } catch (error) {
        console.error(`${what} failed`, error);
        showNotice("error", `${what} did not work. Nothing was changed.`);
      }
      await reload();
    },
    [reload],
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

  const readNumbering = async (projectId: string): Promise<Numbering> => {
    const [project, used] = await Promise.all([
      storage.projects.get(projectId),
      storage.boards.numbersInProject(projectId),
    ]);
    return {
      used,
      suggestion: suggestNextNumber(
        project?.numberPrefix ?? "",
        used.map((entry) => entry.number),
      ),
    };
  };

  const startNewBoard = (place: Place) => {
    setOpen(undefined);
    readNumbering(place.projectId).then(
      (numbering) => setOpen({ kind: "new-board", place, numbering }),
      (error: unknown) => console.error("The project's numbers could not be read", error),
    );
  };

  const startBoardDetails = (board: BoardRecord) => {
    setOpen(undefined);
    readNumbering(board.projectId).then(
      (numbering) => setOpen({ kind: "board-details", board, numbering }),
      (error: unknown) => console.error("The project's numbers could not be read", error),
    );
  };

  const createBoard = (place: Place, details: BoardDetails) =>
    change("Creating the board", async () => {
      const board = await storage.boards.create({ ...place, ...details });
      navigate(`/b/${board.id}`);
    });

  const saveProject = (settings: ProjectSettings, project?: ProjectRecord) =>
    change(project ? "Saving the project" : "Creating the project", () =>
      project ? storage.projects.update(project.id, settings) : storage.projects.create(settings),
    );

  /** The warning for moving boards into a project where their numbers are taken (ORG-3). */
  const clashWarning = async (
    boards: readonly BoardRecord[],
    fromProjectId: string,
    to: Place,
  ): Promise<string | null> => {
    if (to.projectId === fromProjectId) return null;
    const used = await storage.boards.numbersInProject(to.projectId);
    const clashing = boards.filter((board) => numberClashes(board.number, used, board.id).length);
    if (clashing.length === 0) return null;
    const project = placeName(to.projectId, null);
    const numbers = clashing.map((board) => board.number).join(", ");
    return clashing.length === 1
      ? `${numbers} is already used in ${project}. The board is moved all the same and keeps its number.`
      : `${numbers} are already used in ${project}. The boards are moved all the same and keep their numbers.`;
  };

  const actionsFor = (row: TreeRow): SheetAction[] => {
    if (row.kind === "board") {
      const { board } = row;
      return [
        { id: "open", label: "Open", onSelect: () => navigate(`/b/${board.id}`) },
        { id: "details", label: "Title and number…", onSelect: () => startBoardDetails(board) },
        { id: "move", label: "Move to…", onSelect: () => setOpen({ kind: "move-board", board }) },
        {
          id: "export",
          label: "Export as zip",
          onSelect: () => {
            setOpen(undefined);
            startExport({ kind: "board", boardId: board.id }, boardDisplayName(board));
          },
        },
        {
          id: "delete",
          label: "Delete board",
          danger: true,
          onSelect: () => setOpen({ kind: "delete", row }),
        },
      ];
    }
    const place: Place =
      row.kind === "project"
        ? { projectId: row.project.id, folderId: null }
        : { projectId: row.folder.projectId, folderId: row.folder.id };
    const actions: SheetAction[] = [
      { id: "new-board", label: "New board", onSelect: () => startNewBoard(place) },
      {
        id: "new-folder",
        label: "New folder",
        onSelect: () => setOpen({ kind: "new-folder", place }),
      },
    ];
    if (row.kind === "folder") {
      const { folder } = row;
      actions.push(
        {
          id: "rename",
          label: "Rename…",
          onSelect: () => setOpen({ kind: "rename-folder", folder }),
        },
        { id: "move", label: "Move to…", onSelect: () => setOpen({ kind: "move-folder", folder }) },
        {
          id: "export",
          label: "Export as zip",
          onSelect: () => {
            setOpen(undefined);
            startExport({ kind: "folder", folderId: folder.id }, folder.name);
          },
        },
        {
          id: "delete",
          label: "Delete folder",
          danger: true,
          onSelect: () => setOpen({ kind: "delete", row }),
        },
      );
    } else {
      const { project } = row;
      actions.push({
        id: "export",
        label: "Export as zip",
        onSelect: () => {
          setOpen(undefined);
          startExport({ kind: "project", projectId: project.id }, project.name);
        },
      });
    }
    if (row.kind === "project" && row.project.id !== UNFILED_PROJECT_ID) {
      // Unfiled is built in: it keeps its name and settings and cannot be deleted (ORG-4).
      const { project } = row;
      actions.push(
        {
          id: "settings",
          label: "Project settings…",
          onSelect: () => setOpen({ kind: "project-settings", project }),
        },
        {
          id: "delete",
          label: "Delete project",
          danger: true,
          onSelect: () => setOpen({ kind: "delete", row }),
        },
      );
    }
    return actions;
  };

  const pickFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // Cleared, so that choosing the same file again is a change again.
    event.target.value = "";
    void openFilesAndShow(files, navigate).then(reload);
  };

  const close = () => setOpen(undefined);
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
            <div className="tb-home__section-head">
              <h2 id="tb-home-projects">Projects</h2>
              <button
                type="button"
                className="tb-button"
                data-testid="new-project"
                onClick={() => setOpen({ kind: "new-project" })}
              >
                New project
              </button>
            </div>
            <ProjectTree
              rows={rows}
              onToggle={toggleCollapsed}
              onActions={(row) => setOpen({ kind: "actions", row })}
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

      {open?.kind === "actions" ? (
        <ActionSheet
          heading={
            open.row.kind === "board"
              ? boardDisplayName(open.row.board)
              : open.row.kind === "folder"
                ? open.row.folder.name
                : open.row.project.name
          }
          actions={actionsFor(open.row)}
          onClose={close}
        />
      ) : null}

      {open?.kind === "new-project" ? (
        <ProjectDialog onSave={(settings) => saveProject(settings)} onCancel={close} />
      ) : null}
      {open?.kind === "project-settings" ? (
        <ProjectDialog
          project={open.project}
          onSave={(settings) => saveProject(settings, open.project)}
          onCancel={close}
        />
      ) : null}

      {open?.kind === "new-folder" ? (
        <NameDialog
          heading={`New folder in ${placeName(open.place.projectId, open.place.folderId)}`}
          label="Name"
          name=""
          saveLabel="Create folder"
          onSave={(name) =>
            change("Creating the folder", () =>
              storage.folders.create({
                projectId: open.place.projectId,
                parentId: open.place.folderId,
                name,
              }),
            )
          }
          onCancel={close}
        />
      ) : null}
      {open?.kind === "rename-folder" ? (
        <NameDialog
          heading="Rename folder"
          label="Name"
          name={open.folder.name}
          saveLabel="Rename"
          onSave={(name) =>
            change("Renaming the folder", () => storage.folders.rename(open.folder.id, name))
          }
          onCancel={close}
        />
      ) : null}

      {open?.kind === "new-board" ? (
        <BoardDetailsDialog
          heading={`New board in ${placeName(open.place.projectId, open.place.folderId)}`}
          saveLabel="Create board"
          title=""
          number={null}
          isNew
          suggestedNumber={open.numbering.suggestion}
          usedNumbers={open.numbering.used}
          onSave={(details) => createBoard(open.place, details)}
          onCancel={close}
        />
      ) : null}
      {open?.kind === "board-details" ? (
        <BoardDetailsDialog
          heading="Title and number"
          saveLabel="Save"
          title={open.board.title}
          number={open.board.number}
          boardId={open.board.id}
          suggestedNumber={open.numbering.suggestion}
          usedNumbers={open.numbering.used}
          onSave={(details) =>
            change("Saving the board", () => storage.boards.update(open.board.id, details))
          }
          onCancel={close}
        />
      ) : null}

      {open?.kind === "move-board" ? (
        <MoveDialog
          name={boardDisplayName(open.board)}
          destinations={moveDestinations(library, {
            kind: "board",
            projectId: open.board.projectId,
            folderId: open.board.folderId,
          })}
          warningFor={(place) => clashWarning([open.board], open.board.projectId, place)}
          onMove={(place) =>
            change("Moving the board", () => storage.boards.move(open.board.id, place))
          }
          onCancel={close}
        />
      ) : null}
      {open?.kind === "move-folder" ? (
        <MoveDialog
          name={open.folder.name}
          destinations={moveDestinations(library, {
            kind: "folder",
            id: open.folder.id,
            projectId: open.folder.projectId,
            parentId: open.folder.parentId,
          })}
          warningFor={(place) => {
            const inside = new Set(
              folderSubtree(library.folders, library.boards, open.folder.id).boardIds,
            );
            return clashWarning(
              library.boards.filter((board) => inside.has(board.id)),
              open.folder.projectId,
              place,
            );
          }}
          onMove={(place) =>
            change("Moving the folder", () => storage.folders.move(open.folder.id, place))
          }
          onCancel={close}
        />
      ) : null}

      {open?.kind === "delete" ? (
        <DeleteDialog
          row={open.row}
          library={library}
          onCancel={close}
          onDelete={() => {
            const { row } = open;
            return change("Deleting", () =>
              row.kind === "board"
                ? storage.trash.trashBoard(row.id)
                : row.kind === "folder"
                  ? storage.trash.trashFolder(row.id)
                  : storage.trash.trashProject(row.id),
            );
          }}
        />
      ) : null}
    </main>
  );
}

interface DeleteDialogProps {
  readonly row: TreeRow;
  readonly library: Library;
  readonly onDelete: () => void;
  readonly onCancel: () => void;
}

/** Says what goes to the Trash, and that it can come back (TRASH-1). */
function DeleteDialog({ row, library, onDelete, onCancel }: DeleteDialogProps) {
  let what: string;
  let inside = "";
  if (row.kind === "board") {
    what = `the board “${boardDisplayName(row.board)}”`;
  } else if (row.kind === "folder") {
    const subtree = folderSubtree(library.folders, library.boards, row.id);
    what = `the folder “${row.folder.name}”`;
    inside = `${plural(subtree.boardIds.length, "board")} and ${plural(subtree.folderIds.length - 1, "folder")}`;
  } else {
    const folders = library.folders.filter((folder) => folder.projectId === row.id).length;
    what = `the project “${row.project.name}”`;
    inside = `${plural(row.boardCount, "board")} and ${plural(folders, "folder")}`;
  }
  return (
    <ConfirmDialog
      heading="Move to the Trash?"
      confirmLabel="Move to Trash"
      danger
      testId="delete-dialog"
      onConfirm={onDelete}
      onCancel={onCancel}
    >
      <p data-testid="delete-text">
        This moves {what} to the Trash{inside ? `, with the ${inside} in it` : ""}. It can be
        restored from there for {TRASH_RETENTION_DAYS} days.
      </p>
    </ConfirmDialog>
  );
}
