import "./EditorScreen.css";
import type { ComponentType, RefObject } from "react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { createAutosaver } from "@/core/autosave";
import { AUTOSAVE_DEBOUNCE_MS } from "@/core/limits";
import type { BoardRecord } from "@/core/model";
import { DEFAULT_BOARD_TITLE } from "@/core/model";
import type { StyleMode } from "@/core/style";
import { DEFAULT_STYLE_MODE, styleAppState, styleModeOf } from "@/core/style";
import type { CanvasApi, InitialScene } from "@/excalidraw";
import { BoardCanvas } from "@/excalidraw";
import type { BoardLock, BoardRole, Storage } from "@/storage";
import { openBoardLock, openStorage, rememberLaunch } from "@/storage";
import { saveBeforeReload } from "@/ui/beforeReload";
import { Skeleton } from "@/ui/kit/Skeleton";
import { StorageProblem } from "@/ui/StorageProblem";
import { startup } from "@/ui/startupSignal";
import { useThemeStore } from "@/ui/themeStore";
import type { SaveStatus } from "./DocumentIsland";
import { DocumentIsland } from "./DocumentIsland";
import type { DraftBaseline } from "./draftSaver";
import { createDraftSaver, loadScene, takeDraftBaseline } from "./draftSaver";
import { isFirstLaunchBoard } from "./firstBoard";

export interface EditorScreenProps {
  readonly boardId: string;
  /** Creates a blank board in Unfiled and opens it (HOME-2). */
  readonly onQuickSketch: () => void;
}

/**
 * What stands beside the board and outlives it (TREE-14): the Explorer panel and quick open.
 * The board's tools supply it once they have arrived. `root` is the element it draws into,
 * which each board's editor takes in, so the panel shares the editor's layers with
 * Excalidraw's own.
 */
export interface SideHost {
  readonly Component: ComponentType<{ readonly boardId: string }>;
  readonly root: HTMLElement;
}

/**
 * The board in the address, with the side (TREE-14). The editor is made anew for each board,
 * which saves and lets go of the old one first (ARCHITECTURE §5.4); the side is not, so the
 * Explorer stays open, as it was, while boards change under it.
 */
export function BoardScreen({ boardId, onQuickSketch }: EditorScreenProps) {
  const [side, setSide] = useState<SideHost>();
  return (
    <>
      <EditorScreen
        key={boardId}
        boardId={boardId}
        onQuickSketch={onQuickSketch}
        side={side}
        onSide={setSide}
      />
      {side ? <side.Component boardId={boardId} /> : null}
    </>
  );
}

type Problem = { readonly kind: "missing" } | { readonly kind: "failed"; readonly error: unknown };

/** The board as stored, known once storage has been read. */
interface OpenBoard {
  readonly storage: Storage;
  readonly board: BoardRecord;
}

/** The board's tools, downloaded once the canvas has painted the drawing (PERF-1). */
type ToolsModule = typeof import("./tools");
type TitleEdit = import("./tools").TitleEdit;
type EditorToolsView = import("./tools").EditorToolsView;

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
export function EditorScreen({
  boardId,
  onQuickSketch,
  side,
  onSide,
}: EditorScreenProps & {
  readonly side?: SideHost | undefined;
  readonly onSide?: (side: SideHost) => void;
}) {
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

  // "Reload to update" waits for this board's last save (ARCHITECTURE §11).
  useEffect(() => saveBeforeReload(() => flush.current()), []);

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
      side={side}
      onSide={onSide}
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
  readonly side: SideHost | undefined;
  readonly onSide: ((side: SideHost) => void) | undefined;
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
  side,
  onSide,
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
  /** The title being changed: in "Title and number…", or in place in the island (UI-5). */
  const [titleEdit, setTitleEdit] = useState<TitleEdit>(null);
  const number = board?.number ?? null;
  const [takingOver, setTakingOver] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const statusRef = useRef<HTMLButtonElement>(null);
  /** Tries a failed save again. Set while the autosaver runs. */
  const retrySave = useRef<() => void>(() => undefined);
  const [tools, setTools] = useState<ToolsModule>();
  /** What the tools add to the menu, the bottom bar, the canvas and the sidebar. */
  const [toolsView, setToolsView] = useState<EditorToolsView>();
  /** The hash of the draft as this editor last stored it. Before that, the board's record has it. */
  const [savedHash, setSavedHash] = useState<string>();
  /** Set when the stored draft was replaced under this canvas, which must then not be saved. */
  const abandoned = useRef(false);
  const roleNow = useRef(role);
  roleNow.current = role;
  /** The style last written to the settings, as far as this editor knows. */
  const rememberedStyle = useRef<StyleMode | undefined>(undefined);
  const main = useRef<HTMLElement>(null);
  // The side joins this editor's screen before it is painted (TREE-14).
  useLayoutEffect(() => {
    if (side) main.current?.append(side.root);
  }, [side]);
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

  // The tools are fetched once the canvas has painted the drawing, not before: a board opens
  // with the app shell and the canvas and nothing else (PERF-1). `canvas` is set when the drawing
  // has been handed to Excalidraw, and the two frames that follow are its first paint.
  useEffect(() => {
    if (!canvas) return;
    let cancelled = false;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        import("./tools").then(
          (module) => {
            if (!cancelled) setTools(module);
          },
          (error: unknown) => console.error("The board's tools could not be loaded", error),
        );
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [canvas]);

  const flushNow = useCallback(() => flush.current(), [flush]);
  const draftReplaced = useCallback(() => {
    abandoned.current = true;
    onReload();
  }, [onReload]);
  const openBoard = useCallback((id: string) => navigate(`/b/${id}`), [navigate]);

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
    retrySave.current = () => {
      setSaveStatus("saving");
      autosaver.touch();
      void autosaver.flush();
    };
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
      retrySave.current = () => undefined;
    };
  }, [canvas, canSave, storage, boardId, flush]);

  const chooseStyle = useCallback(
    (next: StyleMode) => {
      if (!canvas || readOnly || next === styleMode) return;
      canvas.setStyle(next);
      setStyleMode(next);
      // Without storage yet, the next autosave remembers the style instead.
      if (!storage) return;
      rememberedStyle.current = next;
      void storage.settings.set("lastStyle", next);
    },
    [canvas, readOnly, styleMode, storage],
  );

  const canRename = !readOnly && storage !== undefined && board !== undefined;
  const openDetails = useCallback(() => {
    if (canRename) setTitleEdit("dialog");
  }, [canRename]);
  const editInPlace = useCallback(() => {
    if (canRename) setTitleEdit("inline");
  }, [canRename]);
  const endTitleEdit = useCallback(() => setTitleEdit(null), []);

  const takeOver = useCallback(() => {
    if (!lock) return;
    setTakingOver(true);
    void lock.takeOver().finally(() => setTakingOver(false));
  }, [lock]);

  const goHome = useCallback(() => navigate("/"), [navigate]);

  const closeStatus = useCallback(() => setStatusOpen(false), []);
  const retry = useCallback(() => retrySave.current(), []);
  const statusView = useMemo(
    () => ({
      open: statusOpen,
      anchor: statusRef,
      saveStatus,
      onRetry: retry,
      onClose: closeStatus,
    }),
    [statusOpen, saveStatus, retry, closeStatus],
  );

  return (
    <main ref={main} className="tb-editor" data-testid="editor" data-role={role}>
      <BoardCanvas
        theme={theme}
        initialScene={scene}
        readOnly={readOnly}
        name={title}
        menuItems={toolsView?.menuItems}
        topRight={toolsView?.topRight}
        footer={toolsView?.footer}
        canvasLayer={toolsView?.canvasLayer}
        libraryPanel={toolsView?.libraryPanel}
        onReady={handleReady}
        loadingFallback={<Skeleton />}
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
      {title === undefined ? null : (
        <DocumentIsland
          title={title}
          number={number}
          explorer={toolsView?.explorer ?? null}
          readOnly={readOnly}
          saveStatus={saveStatus}
          saveCount={saveCount}
          draftSince={toolsView?.draftSince ?? null}
          canvasReady={canvas !== undefined}
          canRename={canRename}
          editor={titleEdit === "inline" ? (toolsView?.titleEditor ?? null) : null}
          onOpenDetails={openDetails}
          onEditInPlace={editInPlace}
          statusRef={statusRef}
          statusOpen={statusOpen}
          onStatus={() => setStatusOpen((open) => !open)}
          onDraft={toolsView?.openRevisions}
          onRetry={retry}
          takingOver={takingOver}
          onTakeOver={takeOver}
        />
      )}
      {tools && canvas ? (
        <tools.EditorTools
          boardId={boardId}
          canvas={canvas}
          board={board}
          storage={storage}
          readOnly={readOnly}
          role={roleNow}
          title={title}
          savedHash={savedHash}
          saveCount={saveCount}
          styleMode={styleMode}
          onStyle={chooseStyle}
          theme={theme}
          onToggleTheme={toggleTheme}
          onHome={goHome}
          onQuickSketch={onQuickSketch}
          onRenameInPlace={editInPlace}
          onTitleAndNumber={openDetails}
          titleEdit={titleEdit}
          onTitleEditDone={endTitleEdit}
          status={statusView}
          flush={flushNow}
          onBoardChange={onBoardChange}
          onDraftReplaced={draftReplaced}
          openBoard={openBoard}
          onView={setToolsView}
          onSide={onSide}
        />
      ) : null}
    </main>
  );
}
