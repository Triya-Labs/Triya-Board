import "./EditorScreen.css";
import type { RefObject } from "react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { createAutosaver } from "@/core/autosave";
import { AUTOSAVE_DEBOUNCE_MS } from "@/core/limits";
import type { BoardRecord } from "@/core/model";
import { DEFAULT_BOARD_TITLE } from "@/core/model";
import type { UsedNumber } from "@/core/numbering";
import { suggestNextNumber } from "@/core/numbering";
import type { StyleMode } from "@/core/style";
import { DEFAULT_STYLE_MODE, styleAppState, styleModeOf, toggleStyleMode } from "@/core/style";
import type { CanvasApi, CanvasMenuItem, InitialScene } from "@/excalidraw";
import { BoardCanvas } from "@/excalidraw";
import type { SheetsController, StripStore } from "@/features/sheets";
import type { BoardLock, BoardRole, Storage } from "@/storage";
import { openBoardLock, openStorage, rememberLaunch } from "@/storage";
import type { BoardDetails, BoardDetailsDialog } from "@/ui/BoardDetailsDialog";
import { StorageProblem } from "@/ui/StorageProblem";
import { startup } from "@/ui/startupSignal";
import { useThemeStore } from "@/ui/themeStore";
import type { SaveStatus } from "./BoardBar";
import { BoardBar } from "./BoardBar";
import type { DraftBaseline } from "./draftSaver";
import { createDraftSaver, loadScene, takeDraftBaseline } from "./draftSaver";
import { isFirstLaunchBoard } from "./firstBoard";

export interface EditorScreenProps {
  readonly boardId: string;
  /** Creates a blank board in Unfiled and opens it (HOME-2). */
  readonly onQuickSketch: () => void;
}

type Problem = { readonly kind: "missing" } | { readonly kind: "failed"; readonly error: unknown };

/** The board as stored, known once storage has been read. */
interface OpenBoard {
  readonly storage: Storage;
  readonly board: BoardRecord;
}

/** What the title dialog knows about the numbers of the board's project. */
interface Numbering {
  readonly used: readonly UsedNumber[];
  readonly suggestion: string | null;
}
const NO_NUMBERING: Numbering = { used: [], suggestion: null };

/** The sheet tools, which are downloaded once the canvas is up (PERF-1). */
type SheetsModule = typeof import("@/features/sheets");
/** Revisions and PDF export, downloaded with them. */
type RevisionsModule = typeof import("@/features/revisions");
type RevisionsController = import("@/features/revisions").RevisionsController;
/** Backup status, storage meter, export and import, downloaded with the sheet tools. */
type BackupModule = typeof import("@/features/backup");
/** The annotation tools, downloaded with the sheet tools (ANN-1). */
type AnnotationsModule = typeof import("@/features/annotations");
/** The library panel, downloaded with the sheet tools (LIB-1, LIB-2). */
type LibraryModule = typeof import("@/features/library");
/** PDF page insert, downloaded when it is first asked for (IN-1). */
type InsertModule = typeof import("@/pdf-insert");

type Flush = () => Promise<void>;
const nothingToFlush: Flush = () => Promise.resolve();

/** A value that is supplied later. */
interface Later<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function later<T>(): Later<T> {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** What the first-launch board shows: nothing, in the default style. Matches its stored draft. */
const blankScene = (): InitialScene => ({
  elements: [],
  appState: styleAppState(DEFAULT_STYLE_MODE),
  files: [],
});

/**
 * The board editor: one board on the canvas, saved as the user draws (STO-1), with one editing
 * window per board (STO-6).
 *
 * The canvas is put on screen at once and the board is read from storage next to it, so start-up
 * does not wait for the database (PERF-1). The canvas shows the board when the read is done.
 */
export function EditorScreen({ boardId, onQuickSketch }: EditorScreenProps) {
  const [, navigate] = useLocation();
  // On a first launch the board is new and known to be blank: there is nothing to read.
  const [isFirstBoard] = useState(() => isFirstLaunchBoard(boardId));
  const [firstScene] = useState(() => (isFirstBoard ? undefined : later<InitialScene>()));
  const [canvasShown] = useState(() => later<void>());
  const [open, setOpen] = useState<OpenBoard>();
  const [problem, setProblem] = useState<Problem>();
  const [lock, setLock] = useState<BoardLock>();
  // Not known until the lock has answered. The canvas is editable in the meantime; nothing is
  // saved before the answer is "editor".
  const [role, setRole] = useState<BoardRole>();
  // Bumped when this window takes a board over: the canvas is then reloaded from storage, which
  // holds what the other window drew.
  const [sceneGeneration, setSceneGeneration] = useState(0);
  const flush = useRef<Flush>(nothingToFlush);

  useEffect(() => {
    let cancelled = false;

    const boardLock = openBoardLock({
      boardId,
      // Another window is taking over: stop editing, then save, then let go.
      handOver: async () => {
        if (!cancelled) setRole("viewer");
        await flush.current();
      },
      onRoleChange: (next) => {
        if (cancelled) return;
        if (next === "editor") setSceneGeneration((generation) => generation + 1);
        setRole(next);
      },
    });
    setLock(boardLock);

    (async () => {
      // A first launch has nothing to read, so the database is not opened until the canvas is on
      // screen: opening it earlier only competes with the canvas for the processor (PERF-1).
      if (isFirstBoard) await canvasShown.promise;
      const storage = await openStorage();
      const [board, initialRole, scene] = await Promise.all([
        isFirstBoard
          ? storage.boards.createFirstBoardOnFirstRun(boardId)
          : storage.boards.get(boardId),
        boardLock.role,
        // Read only once the lock has answered: an editor that has just let go has saved by then.
        firstScene ? boardLock.role.then(() => loadScene(storage, boardId)) : undefined,
      ]);
      // Storage has answered either way, so the next start need not treat itself as the first.
      if (board || isFirstBoard) rememberLaunch();
      if (cancelled) return;
      if (!board) {
        if (isFirstBoard) {
          // Not a first launch after all (the hint was missing): the home screen lists the boards.
          navigate("/", { replace: true });
        } else {
          setProblem({ kind: "missing" });
        }
        return;
      }
      void storage.boards.markOpened(boardId);
      setRole(initialRole);
      setOpen({ storage, board });
      if (scene) firstScene?.resolve(scene);
    })().catch((error: unknown) => {
      console.error("The board could not be opened", error);
      if (!cancelled) setProblem({ kind: "failed", error });
    });

    return () => {
      cancelled = true;
      // The lock goes only after the last save has landed, so the next window reads all of it.
      void flush.current().finally(() => boardLock.release());
    };
  }, [boardId, isFirstBoard, firstScene, canvasShown, navigate]);

  const renameBoard = useCallback((board: BoardRecord) => {
    setOpen((current) => current && { ...current, board });
  }, []);
  const reload = useCallback(() => setSceneGeneration((generation) => generation + 1), []);

  const loadInitialScene = useCallback((): InitialScene | Promise<InitialScene> => {
    if (sceneGeneration === 0) return firstScene?.promise ?? blankScene();
    return openStorage().then((storage) => loadScene(storage, boardId));
  }, [sceneGeneration, firstScene, boardId]);

  if (problem?.kind === "missing") {
    return (
      <main className="tb-message" data-testid="board-missing">
        <h1>This board is not here</h1>
        <p>
          It may have been deleted, or the link may be from another device. A deleted board stays in
          the Trash for 30 days.
        </p>
        <Link href="/" className="tb-button tb-button--primary">
          Go to your boards
        </Link>
        <Link href="/trash" className="tb-button">
          Open the Trash
        </Link>
      </main>
    );
  }
  if (problem?.kind === "failed") {
    return <StorageProblem error={problem.error} />;
  }

  return (
    <BoardEditor
      key={sceneGeneration}
      boardId={boardId}
      title={open?.board.title ?? (isFirstBoard ? DEFAULT_BOARD_TITLE : undefined)}
      board={open?.board}
      storage={open?.storage}
      lock={lock}
      role={role}
      loadInitialScene={loadInitialScene}
      flush={flush}
      onCanvasReady={canvasShown.resolve}
      onBoardChange={renameBoard}
      onReload={reload}
      onQuickSketch={onQuickSketch}
    />
  );
}

interface BoardEditorProps {
  readonly boardId: string;
  /** Undefined until the board has been read from storage. */
  readonly title: string | undefined;
  /** Undefined until the board has been read from, or created in, storage. */
  readonly board: BoardRecord | undefined;
  /** Undefined until the board has been read from, or created in, storage. */
  readonly storage: Storage | undefined;
  readonly lock: BoardLock | undefined;
  /** Undefined until the lock has answered. */
  readonly role: BoardRole | undefined;
  /** Called once, when this editor mounts. */
  readonly loadInitialScene: () => InitialScene | Promise<InitialScene>;
  /** Where this editor leaves a function that saves whatever is unsaved. */
  readonly flush: RefObject<Flush>;
  /** Called when the canvas shows the initial scene. */
  readonly onCanvasReady: () => void;
  readonly onBoardChange: (board: BoardRecord) => void;
  /** Loads the board's stored draft onto a new canvas. */
  readonly onReload: () => void;
  readonly onQuickSketch: () => void;
}

/** One loading of a board's draft onto the canvas. Remounted to load it again. */
function BoardEditor({
  boardId,
  title,
  board,
  storage,
  lock,
  role,
  loadInitialScene,
  flush,
  onCanvasReady,
  onBoardChange,
  onReload,
  onQuickSketch,
}: BoardEditorProps) {
  const theme = useThemeStore((state) => state.theme);
  const toggleTheme = useThemeStore((state) => state.toggle);
  const [, navigate] = useLocation();
  const readOnly = role === "viewer";
  const canSave = role === "editor" && storage !== undefined;

  const [scene] = useState(loadInitialScene);
  const [canvas, setCanvas] = useState<CanvasApi>();
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [saveCount, setSaveCount] = useState(0);
  const [styleMode, setStyleMode] = useState<StyleMode>(DEFAULT_STYLE_MODE);
  const [renaming, setRenaming] = useState(false);
  // The dialog is fetched when it is first asked for: it is not part of the editor's start.
  const [DetailsDialog, setDetailsDialog] = useState<typeof BoardDetailsDialog>();
  /** The document numbers of the board's project, read when the title dialog opens (DOC-2). */
  const [numbering, setNumbering] = useState<Numbering>(NO_NUMBERING);
  const number = board?.number ?? null;
  const [takingOver, setTakingOver] = useState(false);
  const [sheetsModule, setSheetsModule] = useState<SheetsModule>();
  /** Sheets on this board: the reconciler, the sheet list and the overlay (SHT-1 … SHT-6). */
  const [sheets, setSheets] = useState<SheetsController>();
  const [revisionsModule, setRevisionsModule] = useState<RevisionsModule>();
  /** Revisions of this board: issuing, the revision list and PDF export (REV-1 … REV-9). */
  const [revisions, setRevisions] = useState<RevisionsController>();
  const [backupModule, setBackupModule] = useState<BackupModule>();
  const [annotations, setAnnotations] = useState<AnnotationsModule>();
  const [library, setLibrary] = useState<LibraryModule>();
  /** The PDF insert dialog, while it is open. */
  const [insertDialog, setInsertDialog] = useState<InsertModule>();
  /** The hash of the draft as this editor last stored it. Before that, the board's record has it. */
  const [savedHash, setSavedHash] = useState<string>();
  /** Set when the stored draft was replaced under this canvas, which must then not be saved. */
  const abandoned = useRef(false);
  const roleNow = useRef(role);
  roleNow.current = role;
  /** The style last written to the settings, as far as this editor knows. */
  const rememberedStyle = useRef<StyleMode | undefined>(undefined);
  /** What the canvas showed when it opened, which is what storage holds. */
  const baseline = useRef<DraftBaseline | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve(scene).then(
      (loaded) => {
        if (cancelled) return;
        const mode = styleModeOf(loaded.appState);
        rememberedStyle.current = mode;
        setStyleMode(mode);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [scene]);

  useEffect(() => {
    if (title === undefined) return;
    document.title = `${number ? `${number} ` : ""}${title} · Triya Board`;
    return () => {
      document.title = "Triya Board";
    };
  }, [title, number]);

  const handleReady = useCallback(
    (ready: CanvasApi) => {
      baseline.current = takeDraftBaseline(ready);
      setCanvas(ready);
      startup.markSettled();
      onCanvasReady();
    },
    [onCanvasReady],
  );

  // The sheet tools are fetched once the canvas has painted the drawing, not before: a board
  // opens with the app shell and the canvas and nothing else (PERF-1). `canvas` is set when the
  // drawing has been handed to Excalidraw, and the two frames that follow are its first paint.
  useEffect(() => {
    if (!canvas) return;
    let cancelled = false;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        import("@/features/sheets").then(
          (module) => {
            if (!cancelled) setSheetsModule(module);
          },
          (error: unknown) => console.error("The sheet tools could not be loaded", error),
        );
        import("@/features/revisions").then(
          (module) => {
            if (!cancelled) setRevisionsModule(module);
          },
          (error: unknown) => console.error("The revision tools could not be loaded", error),
        );
        import("@/features/backup").then(
          (module) => {
            if (!cancelled) setBackupModule(module);
          },
          (error: unknown) => console.error("The backup tools could not be loaded", error),
        );
        import("@/features/annotations").then(
          (module) => {
            if (!cancelled) setAnnotations(module);
          },
          (error: unknown) => console.error("The annotation tools could not be loaded", error),
        );
        import("@/features/library").then(
          (module) => {
            if (!cancelled) setLibrary(module);
          },
          (error: unknown) => console.error("The library could not be loaded", error),
        );
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [canvas]);

  useEffect(() => {
    if (!canvas || !sheetsModule) return;
    const controller = sheetsModule.createSheetsController({
      canvas,
      // Only the window that edits the board keeps its sheets in order; the others look on.
      canWrite: () => roleNow.current === "editor",
    });
    setSheets(controller);
    return () => {
      controller.dispose();
      setSheets(undefined);
    };
  }, [canvas, sheetsModule]);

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
    if (!canvas || !storage || !sheets || !revisionsModule) return;
    const controller = revisionsModule.openRevisions({
      boardId,
      storage,
      canvas,
      sheets,
      canWrite: () => roleNow.current === "editor",
      flush: () => flush.current(),
      fitSheet,
      onBoardChange,
      reloadDraft: () => {
        abandoned.current = true;
        onReload();
      },
      openBoard: (id) => navigate(`/b/${id}`),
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
    flush,
    fitSheet,
    onBoardChange,
    onReload,
    navigate,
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

  // Autosave (ARCHITECTURE §5.3). A layout effect, because its clean-up must take the last
  // snapshot before the canvas underneath unmounts and its scene is gone.
  useLayoutEffect(() => {
    if (!canvas || !canSave || !storage) return;

    const noteStyle = (mode: StyleMode) => {
      if (rememberedStyle.current === mode) return;
      rememberedStyle.current = mode;
      setStyleMode(mode);
      void storage.settings.set("lastStyle", mode);
    };

    const saveDraft = createDraftSaver({
      storage,
      boardId,
      canvas,
      baseline: baseline.current,
      onWriting: () => setSaveStatus("saving"),
    });
    const autosaver = createAutosaver({
      debounceMs: AUTOSAVE_DEBOUNCE_MS,
      save: async () => {
        // The stored draft was replaced by a revision (REV-8): this canvas shows the old one.
        if (abandoned.current) return;
        const outcome = await saveDraft();
        if (outcome.kind !== "saved") return;
        setSavedHash(outcome.draftHash);
        setSaveStatus("saved");
        setSaveCount((count) => count + 1);
        // The style can also be changed in Excalidraw's own panel; either way it is remembered.
        noteStyle(styleModeOf(outcome.appState));
      },
      onError: (error) => {
        console.error("The board could not be saved", error);
        setSaveStatus("error");
      },
    });

    const stopListening = canvas.onChange(autosaver.touch);
    const flushNow = () => void autosaver.flush();
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") flushNow();
    };
    // iPad Safari often never fires beforeunload; these two are what it does fire.
    document.addEventListener("visibilitychange", flushWhenHidden);
    window.addEventListener("pagehide", flushNow);
    flush.current = () => autosaver.flush();
    // The canvas can be on screen before storage is ready. Anything drawn in that moment is
    // picked up here; when nothing was, this save finds nothing changed and writes nothing.
    autosaver.touch();

    return () => {
      stopListening();
      document.removeEventListener("visibilitychange", flushWhenHidden);
      window.removeEventListener("pagehide", flushNow);
      const lastSave = autosaver.flush();
      autosaver.dispose();
      flush.current = () => lastSave;
    };
  }, [canvas, canSave, storage, boardId, flush]);

  const toggleStyle = useCallback(() => {
    if (!canvas || readOnly) return;
    const next = toggleStyleMode(styleMode);
    canvas.setStyle(next);
    setStyleMode(next);
    // Without storage yet, the next autosave remembers the style instead.
    if (!storage) return;
    rememberedStyle.current = next;
    void storage.settings.set("lastStyle", next);
  }, [canvas, readOnly, styleMode, storage]);

  const canRename = !readOnly && storage !== undefined && board !== undefined;
  const startRenaming = useCallback(() => {
    if (!canRename || !storage || !board) return;
    setNumbering(NO_NUMBERING);
    setRenaming(true);
    import("@/ui/BoardDetailsDialog").then(
      // A component is a function, so it must be wrapped or React would call it.
      (module) => setDetailsDialog(() => module.BoardDetailsDialog),
      (error: unknown) => {
        console.error("The title dialog could not be loaded", error);
        setRenaming(false);
      },
    );
    // The dialog is up at once; what it needs to suggest a number and to warn about a duplicate
    // arrives a moment later.
    Promise.all([
      storage.projects.get(board.projectId),
      storage.boards.numbersInProject(board.projectId),
    ]).then(
      ([project, used]) =>
        setNumbering({
          used,
          suggestion: suggestNextNumber(
            project?.numberPrefix ?? "",
            used.map((entry) => entry.number),
          ),
        }),
      (error: unknown) => console.error("The project's numbers could not be read", error),
    );
  }, [canRename, storage, board]);

  const rename = useCallback(
    (details: BoardDetails) => {
      setRenaming(false);
      if (!storage) return;
      storage.boards.update(boardId, details).then(onBoardChange, (error: unknown) => {
        console.error("The board could not be renamed", error);
      });
    },
    [storage, boardId, onBoardChange],
  );

  const takeOver = useCallback(() => {
    if (!lock) return;
    setTakingOver(true);
    void lock.takeOver().finally(() => setTakingOver(false));
  }, [lock]);

  const menuItems = useMemo<CanvasMenuItem[]>(() => {
    const items: CanvasMenuItem[] = [
      { id: "home", label: "Home", onSelect: () => navigate("/") },
      { id: "quick-sketch", label: "Quick sketch", onSelect: onQuickSketch },
    ];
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
    if (!readOnly) {
      items.push(
        { id: "rename-board", label: "Rename board…", onSelect: startRenaming },
        {
          id: "toggle-style",
          label: styleMode === "hand-drawn" ? "Clean style" : "Hand-drawn style",
          onSelect: toggleStyle,
        },
      );
    }
    items.push({
      id: "toggle-theme",
      label: theme === "dark" ? "Light mode" : "Dark mode",
      onSelect: toggleTheme,
    });
    return items;
  }, [
    navigate,
    onQuickSketch,
    readOnly,
    startRenaming,
    styleMode,
    toggleStyle,
    theme,
    toggleTheme,
    sheets,
    fitSheet,
    revisions,
    toggleSheets,
    toggleRevisions,
  ]);

  return (
    <main className="tb-editor" data-testid="editor" data-role={role}>
      <BoardCanvas
        theme={theme}
        initialScene={scene}
        readOnly={readOnly}
        name={title}
        menuItems={menuItems}
        footer={
          title === undefined ? undefined : (
            <BoardBar
              title={title}
              number={number}
              readOnly={readOnly}
              saveStatus={saveStatus}
              saveCount={saveCount}
              styleMode={styleMode}
              onRename={startRenaming}
              onToggleStyle={toggleStyle}
              onAddSheet={sheets?.startPlacing}
              onToggleSheets={sheets && toggleSheets}
              onToggleRevisions={revisions && toggleRevisions}
              backupStatus={backupModule ? <backupModule.BackupStatus compact /> : undefined}
            />
          )
        }
        canvasLayer={
          canvas && sheets && sheetsModule ? (
            <sheetsModule.SheetOverlay controller={sheets} canvas={canvas} />
          ) : undefined
        }
        libraryPanel={
          library &&
          canvas &&
          storage && <library.LibraryPanel canvas={canvas} store={storage} readOnly={readOnly} />
        }
        onReady={handleReady}
        loadingFallback={<div className="tb-editor__message">Loading canvas…</div>}
        errorFallback={
          <div className="tb-editor__message" role="alert">
            <p>The canvas could not be loaded. Check your connection, then reload.</p>
            <button
              type="button"
              className="tb-button tb-button--primary"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
          </div>
        }
      />
      {readOnly ? (
        <div className="tb-read-only" role="status" data-testid="read-only-banner">
          <span>Read-only. This board is being edited in another window.</span>
          <button
            type="button"
            className="tb-button tb-button--primary"
            data-testid="take-over"
            disabled={takingOver}
            onClick={takeOver}
          >
            {takingOver ? "Taking over…" : "Take over editing here"}
          </button>
        </div>
      ) : null}
      {annotations && canvas ? (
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
      {insertDialog && canvas && sheets && storage && !readOnly ? (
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
      {renaming && board !== undefined && DetailsDialog ? (
        <DetailsDialog
          heading="Title and number"
          saveLabel="Save"
          title={board.title}
          number={board.number}
          boardId={board.id}
          suggestedNumber={numbering.suggestion}
          usedNumbers={numbering.used}
          onSave={rename}
          onCancel={() => setRenaming(false)}
        />
      ) : null}
    </main>
  );
}
