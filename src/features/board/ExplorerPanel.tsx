import "./explorerPanel.css";
import type { KeyboardEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ItemRef } from "@/core/explorer/items";
import { EDITOR_EXPLORER_REFRESH_MS } from "@/core/limits";
import { startExport } from "@/features/backup";
import type { ExplorerData, ExplorerReveal } from "@/features/explorer";
import { Explorer } from "@/features/explorer";
import type { Storage } from "@/storage";
import { onStoredChange, openStorage } from "@/storage";
import { BOARDS_CHANGED_EVENT } from "@/ui/appEvents";
import { IconButton } from "@/ui/kit/Button";
import { Tooltip } from "@/ui/kit/Tooltip";
import type { PanelReveal } from "./editorExplorer";
import { closeExplorer, setQuickOpen, useEditorExplorer } from "./editorExplorer";
import { goToShortcut } from "./goTo";

// Quick open comes in the same download: it shares the tree's code (EditorSide).
export { QuickOpen } from "@/features/quickopen";

export interface ExplorerPanelProps {
  /** The board open in the editor: highlighted, and shown when the panel opens. */
  readonly boardId: string;
  readonly onOpenBoard: (boardId: string) => void;
}

async function read(storage: Storage): Promise<ExplorerData> {
  const [projects, folders, boards, latestLabels] = await Promise.all([
    storage.projects.list(),
    storage.folders.listAll(),
    storage.boards.listRecent(),
    storage.revisions.latestLabels(),
  ]);
  return { storage, projects, folders, boards, latestLabels };
}

function holds(data: ExplorerData, item: ItemRef): boolean {
  const list =
    item.kind === "project" ? data.projects : item.kind === "folder" ? data.folders : data.boards;
  return list.some((each) => each.id === item.id);
}

/** After going to another board, the panel shows it without taking the keyboard. */
const QUIETLY: PanelReveal = { target: "current", select: false, focus: false };

/** The launcher the keyboard goes back to when the panel closes (the island's button). */
function focusLauncher(): void {
  document.querySelector<HTMLElement>('[data-testid="board-explorer"]')?.focus();
}

/**
 * The Explorer beside the canvas (TREE-14, REDESIGN.md §4.2, §6): the same tree as on Home,
 * floating over the left of the canvas, under Excalidraw's top row and above its bottom row, so
 * the menu button and the document island stay within reach. The open board is highlighted and
 * scrolled to; "New board" starts next to it. The tree reads storage again a moment after any
 * stored change, here or in another window, never once per stroke.
 *
 * Keys pressed in the panel stay in the panel: Excalidraw listens on the whole document, and a
 * letter typed on a row must not pick a drawing tool. Escape closes the panel once nothing inside
 * it (a menu, a field, a selection) wants Escape first, and the keyboard goes back to the
 * island's Explorer button.
 */
export function ExplorerPanel({ boardId, onOpenBoard }: ExplorerPanelProps) {
  const [data, setData] = useState<ExplorerData>();
  const [failed, setFailed] = useState(false);
  const [collapsed, setCollapsedState] = useState<ReadonlySet<string>>(() => new Set());
  /** Counts reads, so a slow one cannot overwrite the result of a later one. */
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const next = await read(await openStorage());
      if (ticket === latest.current) {
        setData(next);
        setFailed(false);
      }
    } catch (error) {
      console.error("The Explorer could not read the boards", error);
      if (ticket === latest.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    openStorage()
      .then((storage) => storage.settings.get("collapsedTreeNodes"))
      .then(
        (folded) => {
          if (!cancelled && folded) setCollapsedState(new Set(folded));
        },
        (error: unknown) => console.error("The tree's folding could not be read", error),
      )
      .finally(() => {
        if (!cancelled) void reload();
      });
    return () => {
      cancelled = true;
      latest.current += 1;
    };
  }, [reload]);

  // Another board is open: it may be one the panel has not read yet (a board just made).
  const firstBoard = useRef(boardId);
  useEffect(() => {
    if (boardId !== firstBoard.current) void reload();
  }, [boardId, reload]);

  // A stored change (a save, a rename, a move in another window) is read once things are quiet.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.visibilityState === "visible") void reload();
      }, EDITOR_EXPLORER_REFRESH_MS);
    };
    const whenShown = () => {
      if (document.visibilityState === "visible") later();
    };
    const stopListening = onStoredChange(later);
    window.addEventListener(BOARDS_CHANGED_EVENT, later);
    document.addEventListener("visibilitychange", whenShown);
    return () => {
      clearTimeout(timer);
      stopListening();
      window.removeEventListener(BOARDS_CHANGED_EVENT, later);
      document.removeEventListener("visibilitychange", whenShown);
    };
  }, [reload]);

  const setCollapsed = useCallback((next: ReadonlySet<string>) => {
    setCollapsedState(next);
    openStorage()
      .then((storage) => storage.settings.set("collapsedTreeNodes", [...next]))
      .catch((error: unknown) => console.error("The tree's folding could not be kept", error));
  }, []);

  // What to show: the newest ask, or the open board after going to another one. Kept until the
  // tree has read what is to be shown.
  const asked = useEditorExplorer((state) => state.reveal);
  const pending = useRef<PanelReveal | null>(null);
  const [reveal, setReveal] = useState<ExplorerReveal>();
  useEffect(() => {
    pending.current = asked;
  }, [asked]);
  const shownBoard = useRef(boardId);
  useEffect(() => {
    if (boardId === shownBoard.current) return;
    shownBoard.current = boardId;
    pending.current = QUIETLY;
  }, [boardId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `asked` and `boardId` set `pending`.
  useEffect(() => {
    const wanted = pending.current;
    if (!wanted || !data) return;
    const item: ItemRef =
      wanted.target === "current" ? { kind: "board", id: boardId } : wanted.target;
    if (!holds(data, item)) return;
    pending.current = null;
    setReveal({ item, select: wanted.select, focus: wanted.focus });
  }, [data, asked, boardId]);

  const exportItem = useCallback((item: ItemRef, name: string) => {
    if (item.kind === "board") startExport({ kind: "board", boardId: item.id }, name);
    else if (item.kind === "folder") startExport({ kind: "folder", folderId: item.id }, name);
    else startExport({ kind: "project", projectId: item.id }, name);
  }, []);

  const close = () => {
    const hadKeyboard = panel.current?.contains(document.activeElement) ?? false;
    closeExplorer();
    if (hadKeyboard) focusLauncher();
  };
  const panel = useRef<HTMLElement>(null);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing) {
      event.preventDefault();
      close();
    }
    event.stopPropagation();
  };

  return (
    <aside
      ref={panel}
      className="tb-side"
      aria-label="Explorer"
      data-testid="editor-explorer"
      onKeyDown={onKeyDown}
    >
      <header className="tb-side__head">
        <h2 className="tb-side__title">Explorer</h2>
        <Tooltip text="Go to a board" shortcut={goToShortcut()}>
          <IconButton
            icon="search"
            label="Go to a board"
            data-testid="explorer-quick-open"
            onClick={() => setQuickOpen(true)}
          />
        </Tooltip>
        <Tooltip text="Close the Explorer">
          <IconButton
            icon="close"
            label="Close the Explorer"
            data-testid="explorer-close"
            onClick={close}
          />
        </Tooltip>
      </header>
      <div className="tb-side__body" data-testid="editor-explorer-body">
        {data ? (
          <Explorer
            data={data}
            collapsed={collapsed}
            setCollapsed={setCollapsed}
            reload={reload}
            onOpenBoard={onOpenBoard}
            onExport={exportItem}
            currentBoardId={boardId}
            reveal={reveal}
          />
        ) : failed ? (
          <p className="tb-side__message" role="alert">
            The boards could not be read. Close the Explorer and open it again.
          </p>
        ) : null}
      </div>
    </aside>
  );
}
