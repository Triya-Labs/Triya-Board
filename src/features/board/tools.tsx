/**
 * The board's tools: sheets, title strips, revisions and PDF export, backup, annotations, the
 * library and PDF page insert. None of it is needed to put a board on screen, so it is a
 * download of its own, asked for once the canvas has painted the drawing (PERF-1). This module
 * wires the tools to the open board and tells the editor what to show in its menu, its bottom
 * bar, over the canvas and in the sidebar.
 */
import "./tools.css";
import type { ReactNode, RefObject } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { BoardRecord } from "@/core/model";
import type { CanvasApi, CanvasMenuItem } from "@/excalidraw";
import type { RevisionsController } from "@/features/revisions";
import type { SheetsController, StripStore } from "@/features/sheets";
import { noteDraftSaved } from "@/features/thumbnails";
import type { BoardRole, Storage } from "@/storage";

type SheetsModule = typeof import("@/features/sheets");
type RevisionsModule = typeof import("@/features/revisions");
type BackupModule = typeof import("@/features/backup");
type AnnotationsModule = typeof import("@/features/annotations");
type LibraryModule = typeof import("@/features/library");
/** PDF page insert, downloaded when it is first asked for (IN-1). */
type InsertModule = typeof import("@/pdf-insert");

/** What the tools add to the editor's own screen. */
export interface EditorToolsView {
  /** Menu entries, shown after Quick sketch. */
  readonly menuItems: readonly CanvasMenuItem[];
  readonly onAddSheet: (() => void) | undefined;
  readonly onToggleSheets: (() => void) | undefined;
  readonly onToggleRevisions: (() => void) | undefined;
  readonly backupStatus: ReactNode;
  readonly canvasLayer: ReactNode;
  readonly libraryPanel: ReactNode;
}

export interface EditorToolsProps {
  readonly boardId: string;
  readonly canvas: CanvasApi;
  /** Undefined until the board has been read from storage. */
  readonly board: BoardRecord | undefined;
  readonly storage: Storage | undefined;
  readonly readOnly: boolean;
  readonly role: RefObject<BoardRole | undefined>;
  readonly title: string | undefined;
  /** The hash of the draft as the editor last stored it. */
  readonly savedHash: string | undefined;
  readonly saveCount: number;
  readonly flush: () => Promise<void>;
  readonly onBoardChange: (board: BoardRecord) => void;
  /** The stored draft was replaced (REV-8): stop saving this canvas and load the new one. */
  readonly onDraftReplaced: () => void;
  readonly openBoard: (boardId: string) => void;
  readonly onView: (view: EditorToolsView) => void;
}

/** Loads a tool's module once, reporting a failure without stopping the others. */
function useModule<T>(load: () => Promise<T>, what: string): T | undefined {
  const [module, setModule] = useState<T>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: loaded once, on mount.
  useEffect(() => {
    let cancelled = false;
    load().then(
      (loaded) => {
        if (!cancelled) setModule(() => loaded);
      },
      (error: unknown) => console.error(`${what} could not be loaded`, error),
    );
    return () => {
      cancelled = true;
    };
  }, []);
  return module;
}

export function EditorTools({
  boardId,
  canvas,
  board,
  storage,
  readOnly,
  role,
  title,
  savedHash,
  saveCount,
  flush,
  onBoardChange,
  onDraftReplaced,
  openBoard,
  onView,
}: EditorToolsProps) {
  const sheetsModule = useModule<SheetsModule>(
    () => import("@/features/sheets"),
    "The sheet tools",
  );
  const revisionsModule = useModule<RevisionsModule>(
    () => import("@/features/revisions"),
    "The revision tools",
  );
  const backupModule = useModule<BackupModule>(
    () => import("@/features/backup"),
    "The backup tools",
  );
  const annotations = useModule<AnnotationsModule>(
    () => import("@/features/annotations"),
    "The annotation tools",
  );
  const library = useModule<LibraryModule>(() => import("@/features/library"), "The library");
  /** Sheets on this board: the reconciler, the sheet list and the overlay (SHT-1 … SHT-6). */
  const [sheets, setSheets] = useState<SheetsController>();
  /** Revisions of this board: issuing, the revision list and PDF export (REV-1 … REV-9). */
  const [revisions, setRevisions] = useState<RevisionsController>();
  /** The PDF insert dialog, while it is open. */
  const [insertDialog, setInsertDialog] = useState<InsertModule>();
  const number = board?.number ?? null;

  // The board's picture (UI-19) follows each save, once the page is quiet (Phase 18).
  useEffect(() => {
    if (storage && savedHash !== undefined && saveCount > 0) {
      noteDraftSaved({ storage, boardId, canvas, draftHash: savedHash });
    }
  }, [storage, boardId, canvas, savedHash, saveCount]);

  useEffect(() => {
    if (!sheetsModule) return;
    const controller = sheetsModule.createSheetsController({
      canvas,
      // Only the window that edits the board keeps its sheets in order; the others look on.
      canWrite: () => role.current === "editor",
    });
    setSheets(controller);
    return () => {
      controller.dispose();
      setSheets(undefined);
    };
  }, [canvas, sheetsModule, role]);

  useEffect(() => {
    if (!sheets || !storage) return;
    sheets.rememberChoiceIn({
      load: () => storage.settings.get("lastSheet"),
      save: (choice) => storage.settings.set("lastSheet", choice),
    });
  }, [sheets, storage]);

  // The title strips say what the board's record says (TTL-2): told once storage is open, and
  // again whenever the record changes.
  const stripStore = useMemo<StripStore | undefined>(() => {
    if (!storage) return undefined;
    return {
      loadProject: (projectId) => storage.projects.get(projectId),
      loadAuthor: () => storage.settings.get("authorName"),
      saveAuthor: (name) => storage.settings.set("authorName", name),
      saveVariant: (stripVariant) =>
        storage.boards.update(boardId, { stripVariant }).then(onBoardChange),
      loadRevisions: () => storage.revisions.listByBoard(boardId),
    };
  }, [storage, boardId, onBoardChange]);
  useEffect(() => {
    if (sheets && stripStore && board) sheets.showBoard(board, stripStore);
  }, [sheets, stripStore, board]);

  const fitSheet = useCallback(() => {
    if (sheets && sheetsModule) sheetsModule.fitSheetAroundContent(sheets);
  }, [sheets, sheetsModule]);

  useEffect(() => {
    if (!storage || !sheets || !revisionsModule) return;
    const controller = revisionsModule.openRevisions({
      boardId,
      storage,
      canvas,
      sheets,
      canWrite: () => role.current === "editor",
      flush,
      fitSheet,
      onBoardChange,
      reloadDraft: onDraftReplaced,
      openBoard,
    });
    setRevisions(controller);
    return () => {
      controller.dispose();
      setRevisions(undefined);
    };
  }, [
    canvas,
    storage,
    sheets,
    revisionsModule,
    boardId,
    role,
    flush,
    fitSheet,
    onBoardChange,
    onDraftReplaced,
    openBoard,
  ]);

  // The sheet list and the revision list share a place on the screen: one at a time.
  const toggleSheets = useCallback(() => {
    revisions?.closePanel();
    sheets?.togglePanel();
  }, [sheets, revisions]);
  const toggleRevisions = useCallback(() => {
    sheets?.closePanel();
    revisions?.togglePanel();
  }, [sheets, revisions]);

  const menuItems = useMemo<CanvasMenuItem[]>(() => {
    const items: CanvasMenuItem[] = [];
    if (sheets) {
      if (!readOnly) {
        items.push(
          { id: "add-sheet", label: "Add a sheet…", onSelect: sheets.startPlacing },
          { id: "fit-sheet", label: "Fit a sheet around my content", onSelect: fitSheet },
          {
            id: "insert-pdf",
            label: "Insert PDF pages…",
            onSelect: () =>
              void import("@/pdf-insert").then(setInsertDialog, (error: unknown) =>
                console.error("The PDF insert could not be loaded", error),
              ),
          },
        );
      }
      items.push({ id: "sheets", label: "Sheets", onSelect: toggleSheets });
    }
    if (revisions) {
      if (!readOnly) {
        items.push({
          id: "issue-revision",
          label: "Issue revision…",
          onSelect: () => void revisions.startIssue(),
        });
      }
      items.push(
        { id: "revisions", label: "Revisions", onSelect: toggleRevisions },
        { id: "export-pdf", label: "Export PDF", onSelect: () => void revisions.exportCurrent() },
      );
    }
    return items;
  }, [readOnly, sheets, fitSheet, revisions, toggleSheets, toggleRevisions]);

  useEffect(() => {
    onView({
      menuItems,
      onAddSheet: sheets?.startPlacing,
      onToggleSheets: sheets && toggleSheets,
      onToggleRevisions: revisions && toggleRevisions,
      backupStatus: backupModule ? <backupModule.BackupStatus compact /> : undefined,
      canvasLayer:
        sheets && sheetsModule ? (
          <sheetsModule.SheetOverlay controller={sheets} canvas={canvas} />
        ) : undefined,
      // On a tablet the open library covers the bottom bar, so the backup status, which is always
      // on screen (STO-3), is repeated under the library.
      libraryPanel:
        library && storage ? (
          <div className="tb-library-with-status">
            <library.LibraryPanel canvas={canvas} store={storage} readOnly={readOnly} />
            {backupModule ? <backupModule.BackupStatus testId="library-backup-status" /> : null}
          </div>
        ) : undefined,
    });
  }, [
    onView,
    menuItems,
    sheets,
    revisions,
    toggleSheets,
    toggleRevisions,
    backupModule,
    sheetsModule,
    library,
    canvas,
    storage,
    readOnly,
  ]);

  return (
    <>
      {annotations ? (
        <annotations.AnnotationsUi
          canvas={canvas}
          readOnly={readOnly}
          settings={storage?.settings}
        />
      ) : null}
      {sheets && sheetsModule ? (
        <sheetsModule.SheetsUi controller={sheets} readOnly={readOnly} />
      ) : null}
      {revisions && revisionsModule ? (
        <revisionsModule.RevisionsUi
          controller={revisions}
          boardId={boardId}
          draftHash={savedHash ?? board?.draftHash}
          issuedHash={board?.issuedHash}
          readOnly={readOnly}
        />
      ) : null}
      {backupModule ? (
        <backupModule.BackupHost
          storage={storage}
          refreshKey={saveCount}
          board={
            board
              ? { id: board.id, name: `${number ? `${number} ` : ""}${title ?? board.title}` }
              : undefined
          }
        />
      ) : null}
      {insertDialog && sheets && storage && !readOnly ? (
        <insertDialog.InsertPdfDialog
          canvas={canvas}
          sheets={sheets}
          modes={{
            load: () => storage.settings.get("lastInsertMode"),
            save: (mode) => storage.settings.set("lastInsertMode", mode),
          }}
          onClose={() => setInsertDialog(undefined)}
        />
      ) : null}
    </>
  );
}
