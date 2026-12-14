import { useCallback, useEffect, useRef, useState } from "react";
import type { LatestIssue } from "@/core/collection";
import type { BoardRecord, FolderRecord, ProjectRecord, SettingsMap } from "@/core/model";
import type { Storage } from "@/storage";
import { onStoredChange, openStorage, rememberLaunch } from "@/storage";
import { startup } from "@/ui/startupSignal";
import { BOARDS_CHANGED_EVENT } from "./openFiles";

/** Everything the home screen shows, as read from storage at one moment. */
export interface Library {
  readonly storage: Storage;
  /** Projects, folders and boards that are not in the Trash. */
  readonly projects: readonly ProjectRecord[];
  readonly folders: readonly FolderRecord[];
  readonly boards: readonly BoardRecord[];
  /** Boards, most recently opened first. */
  readonly recent: readonly BoardRecord[];
  readonly trashCount: number;
  /** The label of each board's latest revision, by board id (TREE-1). */
  readonly latestLabels: ReadonlyMap<string, string>;
  /** The label and date of each board's latest revision, by board id (UI-18). */
  readonly issues: ReadonlyMap<string, LatestIssue>;
}

export type LibraryState =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly error: unknown }
  | { readonly status: "ready"; readonly library: Library };

async function read(storage: Storage): Promise<Library> {
  const [projects, folders, recent, trashCount, issues] = await Promise.all([
    storage.projects.list(),
    storage.folders.listAll(),
    storage.boards.listRecent(),
    storage.trash.count(),
    storage.revisions.latestIssues(),
  ]);
  const latestLabels = new Map([...issues].map(([boardId, issue]) => [boardId, issue.label]));
  return { storage, projects, folders, boards: recent, recent, trashCount, latestLabels, issues };
}

export interface UseLibrary {
  readonly state: LibraryState;
  /** Reads everything again. Call after any change. */
  readonly reload: () => Promise<void>;
  /** The projects and folders folded shut in the tree. */
  readonly collapsed: ReadonlySet<string>;
  readonly toggleCollapsed: (id: string) => void;
  /** Folds exactly these projects and folders shut, and remembers it. */
  readonly setCollapsed: (next: ReadonlySet<string>) => void;
  /** How Home was last set to show its boards on this device, read before the first listing. */
  readonly homeView: SettingsMap["homeView"] | undefined;
}

/**
 * Loads the home screen's data and keeps it current. On a very first launch that somehow got
 * here (the launch hint was missing), it creates the first board and reports it through
 * `onFirstBoard` instead (HOME-3).
 */
export function useLibrary(onFirstBoard: (boardId: string) => void): UseLibrary {
  const [state, setState] = useState<LibraryState>({ status: "loading" });
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [homeView, setHomeView] = useState<SettingsMap["homeView"]>();
  /** Counts reads, so a slow one cannot overwrite the result of a later one. */
  const latest = useRef(0);
  const firstBoard = useRef(onFirstBoard);
  firstBoard.current = onFirstBoard;

  const reload = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const library = await read(await openStorage());
      if (ticket === latest.current) setState({ status: "ready", library });
    } catch (error) {
      console.error("The boards could not be listed", error);
      if (ticket === latest.current) setState({ status: "failed", error });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const storage = await openStorage();
      // A first launch normally never gets here: the app opens the first board directly. This
      // covers a device where the launch hint is unavailable or has outlived the stored data.
      const first = await storage.boards.createFirstBoardOnFirstRun();
      rememberLaunch();
      if (cancelled) return;
      if (first) {
        firstBoard.current(first.id);
        return;
      }
      const [folded, view] = await Promise.all([
        storage.settings.get("collapsedTreeNodes"),
        storage.settings.get("homeView"),
      ]);
      if (cancelled) return;
      if (folded) setCollapsed(new Set(folded));
      setHomeView(view);
      await reload();
      startup.markSettled();
    })().catch((error: unknown) => {
      console.error("The boards could not be listed", error);
      if (!cancelled) setState({ status: "failed", error });
    });
    return () => {
      cancelled = true;
      // A read that is still under way must not land on an unmounted screen's state.
      latest.current += 1;
    };
  }, [reload]);

  // Another window, or a file dropped onto the app, may have changed things. A change stored
  // in another window is announced on the `triya-changes` channel, and the tree follows it
  // while it is visible (TREE-11); a hidden one reads everything when it is shown again.
  useEffect(() => {
    let frame = 0;
    const refresh = () => {
      if (document.visibilityState !== "visible" || latest.current === 0 || frame !== 0) return;
      // Several changes in a row are read once.
      frame = requestAnimationFrame(() => {
        frame = 0;
        void reload();
      });
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener(BOARDS_CHANGED_EVENT, refresh);
    const stopListening = onStoredChange(refresh);
    return () => {
      cancelAnimationFrame(frame);
      stopListening();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener(BOARDS_CHANGED_EVENT, refresh);
    };
  }, [reload]);

  const remember = useCallback((next: ReadonlySet<string>) => {
    openStorage()
      .then((storage) => storage.settings.set("collapsedTreeNodes", [...next]))
      .catch((error: unknown) => console.error("The tree's state could not be kept", error));
  }, []);

  const toggleCollapsed = useCallback(
    (id: string) => {
      setCollapsed((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        remember(next);
        return next;
      });
    },
    [remember],
  );

  const setFolded = useCallback(
    (next: ReadonlySet<string>) => {
      setCollapsed(next);
      remember(next);
    },
    [remember],
  );

  return { state, reload, collapsed, toggleCollapsed, setCollapsed: setFolded, homeView };
}
