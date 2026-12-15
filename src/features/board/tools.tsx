/**
 * The board's tools: sheets, title strips, revisions and PDF export, backup, annotations, the
 * library and PDF page insert, and the parts of the editor's layout that use them (the PDF menu,
 * the view group, the status popover, the first-use cue). None of it is needed to put a board on
 * screen, so it is a download of its own, asked for once the canvas has painted the drawing
 * (PERF-1). This module wires the tools to the open board and tells the editor what to show in
 * its menu, its top right, its bottom row, over the canvas and in the sidebar.
 */
import "./tools.css";
import type { ReactNode, RefObject } from "react";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useLocation } from "wouter";
import type { BoardRecord } from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import { outputReadiness } from "@/core/readiness";
import type { StyleMode } from "@/core/style";
import type { Theme } from "@/core/theme";
import type { CanvasApi, CanvasMenuItem, DockContent, DockMemory, DockTab } from "@/excalidraw";
import { DEFAULT_DOCK_MEMORY, dockTabLabel, parseDockMemory } from "@/excalidraw";
import type { AnnotationsController } from "@/features/annotations";
import type { RevisionsController, RevisionsState } from "@/features/revisions";
import type { SheetsController, SheetsState, StripStore } from "@/features/sheets";
import { useBoardThumbnail } from "@/features/thumbnails";
import type { BoardRole, Storage } from "@/storage";
import { openAbout } from "@/ui/appEvents";
import type { BoardDetails } from "@/ui/BoardDetailsDialog";
import { feedbackHref, openFeedback } from "@/ui/feedback";
import { openHelp } from "@/ui/help";
import { Icon } from "@/ui/icons";
import { InlineEdit } from "@/ui/kit/InlineEdit";
import type { SaveStatus } from "./DocumentIsland";
import type { SideHost } from "./EditorScreen";
import { sideHost } from "./EditorSide";
import { revealPlace, setQuickOpen, toggleExplorer, useEditorExplorer } from "./editorExplorer";
import { FirstUseCue } from "./FirstUseCue";
import { goToShortcut } from "./goTo";
import { HelpButton } from "./HelpButton";
import { PdfMenu } from "./PdfMenu";
import { StatusPopover } from "./StatusPopover";
import { TitleDialog } from "./TitleDialog";
import { ViewGroup } from "./ViewGroup";

type SheetsModule = typeof import("@/features/sheets");
type RevisionsModule = typeof import("@/features/revisions");
type BackupModule = typeof import("@/features/backup");
type AnnotationsModule = typeof import("@/features/annotations");
type LibraryModule = typeof import("@/features/library");
/** PDF page insert, downloaded when it is first asked for (IN-1). */
type InsertModule = typeof import("@/pdf-insert");

/** What the tools add to the editor's own screen. */
export interface EditorToolsView {
  /** Menu entries, each in its group (UI-8). */
  readonly menuItems: readonly CanvasMenuItem[];
  /** The PDF menu, at the top right (UI-6). */
  readonly topRight: ReactNode;
  /** The view group, at the right of the bottom row (UI-6). */
  readonly footer: ReactNode;
  readonly canvasLayer: ReactNode;
  /** The dock's tabs, pin and remembered tab (UI-11). */
  readonly dock: DockContent;
  /** The label of the latest revision while the draft has changed since it (REV-9), or null. */
  readonly draftSince: string | null;
  /** The field that edits the title in place, while `titleEdit` is "inline" (UI-5). */
  readonly titleEditor: ReactNode;
  /** Shows the board's revisions: what the island's Draft word does (UI-16). */
  readonly openRevisions: (() => void) | undefined;
  /**
   * The island's Explorer button and its breadcrumb: the project's name, none for Unfiled
   * (UI-5), which shows the board's place in the Explorer (TREE-14).
   */
  readonly explorer: ReactNode;
}

/** How the title is being changed: in "Title and number…", or in place in the island. */
export type TitleEdit = "dialog" | "inline" | null;

/** The document island's status popover, open while `open` is set (UI-5). */
export interface StatusView {
  readonly open: boolean;
  readonly anchor: RefObject<HTMLElement | null>;
  readonly saveStatus: SaveStatus;
  readonly onRetry: () => void;
  readonly onClose: () => void;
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
  readonly styleMode: StyleMode;
  readonly onStyle: (mode: StyleMode) => void;
  readonly theme: Theme;
  readonly onToggleTheme: () => void;
  /** What the canvas menu's Board group does (UI-8). */
  readonly onHome: () => void;
  readonly onQuickSketch: () => void;
  readonly onRenameInPlace: () => void;
  readonly onTitleAndNumber: () => void;
  readonly titleEdit: TitleEdit;
  readonly onTitleEditDone: () => void;
  readonly status: StatusView;
  readonly flush: () => Promise<void>;
  readonly onBoardChange: (board: BoardRecord) => void;
  /** The stored draft was replaced (REV-8): stop saving this canvas and load the new one. */
  readonly onDraftReplaced: () => void;
  readonly openBoard: (boardId: string) => void;
  readonly onView: (view: EditorToolsView) => void;
  /** Hands the Explorer panel and quick open to the board's route (TREE-14). */
  readonly onSide: ((side: SideHost) => void) | undefined;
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

const noSubscribe = (): (() => void) => () => undefined;
const noRevisions = (): RevisionsState | undefined => undefined;
const noSheets = (): SheetsState | undefined => undefined;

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
  styleMode,
  onStyle,
  theme,
  onToggleTheme,
  onHome,
  onQuickSketch,
  onRenameInPlace,
  onTitleAndNumber,
  titleEdit,
  onTitleEditDone,
  status,
  flush,
  onBoardChange,
  onDraftReplaced,
  openBoard,
  onView,
  onSide,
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
  /** The annotation tools of this canvas (ANN-1, ANN-2). */
  const [annotationTools, setAnnotationTools] = useState<AnnotationsController>();
  /** Whether the first-use cue was dismissed on this device (UI-10); undefined until read. */
  const [cueDismissed, setCueDismissed] = useState<boolean>();
  const number = board?.number ?? null;

  // The board's picture (UI-19) follows each save, once the page is quiet (Phase 18).
  useBoardThumbnail({ storage, boardId, canvas, savedHash, saveCount });

  useEffect(() => {
    if (!annotations) return;
    const controller = annotations.openAnnotations({
      canvas,
      // A window that only looks on draws nothing. Before the lock has answered, the canvas is
      // editable, as everywhere else.
      canWrite: () => role.current !== "viewer",
      settings: storage?.settings,
    });
    setAnnotationTools(controller);
    return () => {
      controller.dispose();
      setAnnotationTools(undefined);
    };
  }, [annotations, canvas, role, storage]);

  useEffect(() => {
    if (!storage) return;
    let cancelled = false;
    storage.settings.get("firstUseCueDismissed").then(
      (value) => {
        if (!cancelled) setCueDismissed(value === true);
      },
      (error: unknown) => {
        console.error("The first-use cue setting could not be read", error);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [storage]);
  const dismissCue = useCallback(() => {
    setCueDismissed(true);
    void storage?.settings.set("firstUseCueDismissed", true);
  }, [storage]);

  // The project's name, for the island's breadcrumb (UI-5).
  const [project, setProject] = useState<string | null>(null);
  const projectId = board?.projectId;
  useEffect(() => {
    if (!storage || !projectId || projectId === UNFILED_PROJECT_ID) {
      setProject(null);
      return;
    }
    let cancelled = false;
    storage.projects.get(projectId).then(
      (record) => {
        if (!cancelled) setProject(record?.name ?? null);
      },
      (error: unknown) => console.error("The board's project could not be read", error),
    );
    return () => {
      cancelled = true;
    };
  }, [storage, projectId]);

  // The Explorer beside the canvas and quick open (TREE-14), for every board from now on.
  useEffect(() => onSide?.(sideHost()), [onSide]);
  const explorerOpen = useEditorExplorer((state) => state.open);
  const folderId = board?.folderId ?? null;
  const explorer = useMemo(
    () => (
      <>
        <button
          type="button"
          className="tb-doc__explorer"
          data-testid="board-explorer"
          aria-label="Explorer"
          aria-pressed={explorerOpen}
          title="Explorer"
          onClick={toggleExplorer}
        >
          <Icon name="explorer" />
        </button>
        {project !== null && projectId ? (
          <button
            type="button"
            className="tb-doc__crumb"
            data-testid="board-project"
            title={project}
            aria-label={`${project}. Show in the Explorer`}
            onClick={() => revealPlace(projectId, folderId)}
          >
            {project}
          </button>
        ) : null}
      </>
    ),
    [explorerOpen, project, projectId, folderId],
  );

  // "Title and number…" and the title edited in place (DOC-1, UI-5).
  const saveTitle = useCallback(
    (details: Partial<BoardDetails>) => {
      onTitleEditDone();
      if (!storage || !board) return;
      // A number taken away arrives as null, which counts as a change.
      const number = details.number === undefined ? board.number : details.number;
      if (details.title === board.title && number === board.number) return;
      storage.boards.update(boardId, details).then(onBoardChange, (error: unknown) => {
        console.error("The board could not be renamed", error);
      });
    },
    [storage, board, boardId, onBoardChange, onTitleEditDone],
  );
  // Memoised: it goes to the editor through `onView`, and a new element there each time would
  // render the editor again, and this again, without end.
  const boardTitle = board?.title;
  const titleEditor = useMemo(
    () =>
      titleEdit === "inline" && boardTitle !== undefined ? (
        <InlineEdit
          value={boardTitle}
          label="Board title"
          testId="title-inline-edit"
          onCommit={(name) => saveTitle({ title: name })}
          onCancel={onTitleEditDone}
        />
      ) : null,
    [titleEdit, boardTitle, saveTitle, onTitleEditDone],
  );

  const openInsertPdf = useCallback(() => {
    void import("@/pdf-insert").then(setInsertDialog, (error: unknown) =>
      console.error("The PDF insert could not be loaded", error),
    );
  }, []);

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
      insertPdf: openInsertPdf,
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
    openInsertPdf,
  ]);

  // The dock (UI-11): its tab shown last and its pin, remembered on the device.
  const [dockMemory, setDockMemory] = useState<DockMemory>(DEFAULT_DOCK_MEMORY);
  useEffect(() => {
    if (!storage) return;
    let cancelled = false;
    storage.settings.get("dock").then(
      (value) => {
        if (!cancelled) setDockMemory(parseDockMemory(value));
      },
      (error: unknown) => console.error("The dock's last state could not be read", error),
    );
    return () => {
      cancelled = true;
    };
  }, [storage]);
  const rememberDock = useCallback(
    (change: Partial<DockMemory>) => {
      setDockMemory((current) => {
        const next = { ...current, ...change };
        if (next.tab === current.tab && next.pinned === current.pinned) return current;
        void storage?.settings.set("dock", next).catch((error: unknown) => {
          console.error("The dock's state could not be remembered", error);
        });
        return next;
      });
    },
    [storage],
  );
  const onDockTab = useCallback((tab: DockTab) => rememberDock({ tab }), [rememberDock]);
  const onDockPin = useCallback((pinned: boolean) => rememberDock({ pinned }), [rememberDock]);
  /** Opens the dock on a tab: the PDF menu, the canvas menu and the first-use cue use it. */
  const openTab = useCallback((tab: DockTab) => canvas.openDock(tab), [canvas]);
  const openSheets = useMemo(
    () => (sheets ? () => openTab("sheets") : undefined),
    [sheets, openTab],
  );
  const openRevisionsTab = useMemo(
    () => (revisions ? () => openTab("revisions") : undefined),
    [revisions, openTab],
  );
  // The first-use cue's "Add sheet": the Sheets tab, with the paper chooser open over it.
  const addSheetFromCue = useMemo(
    () =>
      sheets
        ? () => {
            openTab("sheets");
            sheets.startPlacing();
          }
        : undefined,
    [sheets, openTab],
  );
  const sheetsState = useSyncExternalStore(
    sheets?.subscribe ?? noSubscribe,
    sheets ? sheets.getState : noSheets,
  );
  const sheetCount = sheetsState?.sheets.length;
  const sheetsLabel = dockTabLabel("sheets", sheetCount);

  // Whether the draft has changed since the latest revision (REV-9): the island says so.
  const revisionsState = useSyncExternalStore(
    revisions?.subscribe ?? noSubscribe,
    revisions ? revisions.getState : noRevisions,
  );
  const latest = revisionsState?.revisions?.at(-1);
  const draftHash = savedHash ?? board?.draftHash;
  const issuedHash = board?.issuedHash;
  const draftSince =
    latest !== undefined &&
    draftHash !== undefined &&
    issuedHash != null &&
    draftHash !== issuedHash
      ? latest.label
      : null;

  // What output the board is ready for (UI-15): measured after each save and when an output
  // menu opens, never while drawing.
  useEffect(() => {
    if (saveCount >= 0) revisions?.measure();
  }, [revisions, saveCount]);
  const measured = revisionsState?.measure;
  const latestLabel = latest?.label ?? null;
  const readiness = useMemo(
    () =>
      measured
        ? outputReadiness({
            ...measured,
            readOnly,
            latestLabel,
            changedSinceLatest: draftSince !== null,
          })
        : undefined,
    [measured, readOnly, latestLabel, draftSince],
  );
  const [, navigate] = useLocation();
  const openTrash = useCallback(() => navigate("/trash"), [navigate]);
  const measure = useMemo(() => revisions && (() => revisions.measure()), [revisions]);
  const boardName =
    board !== undefined ? `${number ? `${number} ` : ""}${title ?? board.title}` : undefined;

  const downloadLabel = readiness?.download.label ?? "Download draft PDF";
  const downloadDraft = useMemo(
    () => (revisions ? () => void revisions.exportCurrent() : undefined),
    [revisions],
  );
  const issue = useMemo(
    () => (revisions ? () => void revisions.startIssue() : undefined),
    [revisions],
  );

  // Help (HELP-2): in the canvas menu's Help group and behind the bottom row's help button.
  // Triya Board's own help page comes first; Excalidraw's help, its keyboard shortcuts, stays
  // for reference.
  const helpItems = useMemo<CanvasMenuItem[]>(() => {
    const items: CanvasMenuItem[] = [
      {
        id: "help",
        label: "Triya Board help",
        group: "help",
        icon: "help",
        onSelect: () => openHelp(),
      },
      {
        id: "shortcuts",
        label: "Keyboard shortcuts",
        group: "help",
        icon: "keyboard",
        shortcut: "?",
        onSelect: () => canvas.openShortcuts(),
      },
    ];
    const feedback = feedbackHref();
    if (feedback !== null) {
      items.push({
        id: "feedback",
        label: "Report bugs",
        group: "help",
        icon: "feedback",
        onSelect: () => openFeedback(feedback),
      });
    }
    items.push({
      id: "about",
      label: "About Triya Board",
      group: "help",
      icon: "about",
      onSelect: openAbout,
    });
    return items;
  }, [canvas]);

  // The canvas menu (UI-8). Excalidraw's own items join their groups (src/excalidraw).
  const menuItems = useMemo<CanvasMenuItem[]>(() => {
    const items: CanvasMenuItem[] = [
      { id: "home", label: "Home", group: "board", icon: "home", onSelect: onHome },
      {
        id: "quick-sketch",
        label: "Quick sketch",
        group: "board",
        icon: "new-board",
        onSelect: onQuickSketch,
      },
      {
        id: "explorer",
        label: explorerOpen ? "Hide the Explorer" : "Explorer",
        group: "board",
        icon: "explorer",
        onSelect: toggleExplorer,
      },
      {
        id: "go-to-board",
        label: "Go to a board…",
        group: "board",
        icon: "quick-open",
        shortcut: goToShortcut(),
        onSelect: () => setQuickOpen(true),
      },
    ];
    if (!readOnly) {
      items.push(
        {
          id: "rename-inline",
          label: "Rename",
          group: "board",
          icon: "rename",
          onSelect: onRenameInPlace,
        },
        {
          id: "rename-board",
          label: "Title and number…",
          group: "board",
          icon: "board",
          onSelect: onTitleAndNumber,
        },
      );
    }
    if (openSheets) {
      items.push({
        id: "sheets",
        label: sheetsLabel,
        group: "insert",
        icon: "sheets",
        onSelect: openSheets,
      });
    }
    if (sheets && !readOnly) {
      items.push({
        id: "insert-pdf",
        label: "Insert PDF pages…",
        group: "insert",
        icon: "insert-pdf",
        // Also where people look for a way to bring something in: the toolbar (D-115).
        moreTools: true,
        onSelect: openInsertPdf,
      });
    }
    if (revisions && downloadDraft) {
      items.push({
        id: "export-pdf",
        label: downloadLabel,
        group: "output",
        icon: "download",
        onSelect: downloadDraft,
      });
      if (!readOnly && issue) {
        items.push({
          id: "issue-revision",
          label: "Issue revision…",
          group: "output",
          icon: "issue",
          onSelect: issue,
        });
      }
    }
    if (openRevisionsTab) {
      items.push({
        id: "revisions",
        label: "Revisions",
        group: "output",
        icon: "revision",
        onSelect: openRevisionsTab,
      });
    }
    if (!readOnly) {
      const handDrawn = styleMode === "hand-drawn";
      items.push({
        id: "toggle-style",
        label: handDrawn ? "Clean style" : "Hand-drawn style",
        group: "view",
        icon: handDrawn ? "style-clean" : "style-hand-drawn",
        onSelect: () => onStyle(handDrawn ? "clean" : "hand-drawn"),
      });
    }
    items.push(
      {
        id: "toggle-theme",
        label: theme === "dark" ? "Light mode" : "Dark mode",
        group: "view",
        icon: theme === "dark" ? "theme-light" : "theme-dark",
        onSelect: onToggleTheme,
      },
      ...helpItems,
    );
    return items;
  }, [
    helpItems,
    explorerOpen,
    onHome,
    onQuickSketch,
    onRenameInPlace,
    onTitleAndNumber,
    styleMode,
    onStyle,
    theme,
    onToggleTheme,
    readOnly,
    sheets,
    openSheets,
    sheetsLabel,
    openInsertPdf,
    revisions,
    downloadDraft,
    downloadLabel,
    issue,
    openRevisionsTab,
  ]);

  useEffect(() => {
    onView({
      menuItems,
      topRight: (
        <PdfMenu
          readOnly={readOnly}
          readiness={readiness}
          latestLabel={latestLabel}
          onOpen={measure}
          onDownloadDraft={downloadDraft}
          onIssue={issue}
          onInsertPdf={sheets && storage && !readOnly ? openInsertPdf : undefined}
          onEmptyTrash={openTrash}
          onSheets={openSheets}
          sheetsLabel={sheetsLabel}
          onRevisions={openRevisionsTab}
        />
      ),
      // The bottom row: the backup status on the left, always on screen (STO-3), and the view
      // group on the right, then the help button in the place of Excalidraw's "?" (HELP-2).
      footer: (
        <div className="tb-footer-row" data-testid="board-bar">
          {backupModule ? <backupModule.BackupStatus compact /> : <span />}
          <ViewGroup
            styleMode={styleMode}
            onStyle={onStyle}
            readOnly={readOnly}
            annotations={annotationTools}
          />
          <HelpButton items={helpItems} />
        </div>
      ),
      canvasLayer:
        sheets && sheetsModule ? (
          <sheetsModule.SheetOverlay controller={sheets} canvas={canvas} />
        ) : undefined,
      dock: {
        library:
          library && storage ? (
            <library.LibraryPanel canvas={canvas} store={storage} readOnly={readOnly} />
          ) : undefined,
        sheets:
          sheets && sheetsModule ? (
            <sheetsModule.SheetsTab
              controller={sheets}
              readOnly={readOnly}
              onInsertPdf={storage ? openInsertPdf : undefined}
            />
          ) : undefined,
        revisions:
          revisions && revisionsModule ? (
            <revisionsModule.RevisionsDockPanel
              controller={revisions}
              boardId={boardId}
              draftHash={draftHash}
              issuedHash={issuedHash}
              readOnly={readOnly}
              readiness={readiness}
              onInsertPdf={storage && !readOnly ? openInsertPdf : undefined}
              onEmptyTrash={openTrash}
            />
          ) : undefined,
        // On a tablet the dock covers the bottom row, so the backup status (STO-3) is repeated
        // under it.
        footer: backupModule ? (
          <backupModule.BackupStatus testId="dock-backup-status" />
        ) : undefined,
        sheetCount,
        pinned: dockMemory.pinned,
        onPin: onDockPin,
        lastTab: dockMemory.tab,
        onTab: onDockTab,
      },
      draftSince,
      titleEditor,
      openRevisions: openRevisionsTab,
      explorer,
    });
  }, [
    titleEditor,
    readiness,
    latestLabel,
    measure,
    openInsertPdf,
    openTrash,
    explorer,
    onView,
    menuItems,
    helpItems,
    readOnly,
    downloadDraft,
    issue,
    sheets,
    revisions,
    openSheets,
    openRevisionsTab,
    sheetsLabel,
    sheetCount,
    revisionsModule,
    boardId,
    draftHash,
    issuedHash,
    dockMemory,
    onDockPin,
    onDockTab,
    styleMode,
    onStyle,
    annotationTools,
    backupModule,
    sheetsModule,
    library,
    canvas,
    storage,
    draftSince,
  ]);

  return (
    <>
      {annotations && annotationTools ? (
        <annotations.AnnotationsUi
          controller={annotationTools}
          canvas={canvas}
          readOnly={readOnly}
        />
      ) : null}
      {readOnly ? null : (
        <FirstUseCue
          canvas={canvas}
          dismissed={cueDismissed}
          onDismiss={dismissCue}
          onAddSheet={addSheetFromCue}
          onInsertPdf={sheets && storage ? openInsertPdf : undefined}
        />
      )}
      {titleEdit === "dialog" && board && storage ? (
        <TitleDialog
          storage={storage}
          board={board}
          onSave={saveTitle}
          onCancel={onTitleEditDone}
        />
      ) : null}
      {status.open ? (
        <StatusPopover
          anchor={status.anchor}
          readOnly={readOnly}
          saveStatus={status.saveStatus}
          draftSince={draftSince}
          onRetry={status.onRetry}
          onClose={status.onClose}
          backup={backupModule ? <backupModule.BackupSummary onAction={status.onClose} /> : null}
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
          boardName={boardName}
          readiness={readiness}
          onInsertPdf={storage && !readOnly ? openInsertPdf : undefined}
          onEmptyTrash={openTrash}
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
