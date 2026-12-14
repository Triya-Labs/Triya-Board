import "./HomeScreen.css";
import type { ChangeEvent, CSSProperties } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useLocation } from "wouter";
import type { CollectionPlace } from "@/core/collection";
import { RECENT_PLACE } from "@/core/collection";
import type { ItemRef } from "@/core/explorer/items";
import { RECENT_BOARDS_SHOWN } from "@/core/limits";
import { searchBoards, searchTerms } from "@/core/search";
import type { ThemeChoice } from "@/core/theme";
import { BackupHost, BackupStatus, startExport } from "@/features/backup";
import { Explorer, sendExplorerCommand } from "@/features/explorer";
import { ThumbnailBackfill } from "@/features/thumbnails";
import { INSTALL_OFFER_EVENT, installOffer } from "@/ui/install";
import { StorageProblem } from "@/ui/StorageProblem";
import { Collection } from "./Collection";
import { HomeHeader } from "./HomeHeader";
import { NavPlaces, PaneSplitter, TrashLink, useDrawer } from "./HomeNav";
import type { HomeViewState } from "./homeState";
import { initialHomeView, keepHomeView, keepScroll, keptScrollFor } from "./homeState";
import { openFilesAndShow } from "./openFiles";
import { useLibrary } from "./useLibrary";

export interface HomeScreenProps {
  /** Creates a blank board in Unfiled and opens it (HOME-2). */
  readonly onQuickSketch: () => void;
  /** The theme chosen: light, dark or the system's (UI-18). */
  readonly themeChoice: ThemeChoice;
  readonly onChooseTheme: (choice: ThemeChoice) => void;
}

function subscribeToInstallOffer(onChange: () => void): () => void {
  window.addEventListener(INSTALL_OFFER_EVENT, onChange);
  return () => window.removeEventListener(INSTALL_OFFER_EVENT, onChange);
}

/**
 * The home screen (HOME-1, UI-18): a visual index for returning work. One header row with
 * search, Open file and Quick sketch; on the left Recent, All boards, the Explorer (projects,
 * folders, boards), the Trash and the backup status; on the right one collection of boards,
 * as cards with pictures or as a drawing register.
 *
 * On the very first launch there is nothing to list, so the app goes straight to a blank canvas
 * instead (HOME-3).
 */
export function HomeScreen({ onQuickSketch, themeChoice, onChooseTheme }: HomeScreenProps) {
  const [, navigate] = useLocation();
  // Chrome and Edge offer to install the app; the offer is kept for the menu (PRV-2).
  const canInstall = useSyncExternalStore(subscribeToInstallOffer, installOffer) !== null;
  const { state, reload, collapsed, setCollapsed, homeView } = useLibrary((boardId) =>
    navigate(`/b/${boardId}`, { replace: true }),
  );
  const [query, setQuery] = useState("");
  const [view, setView] = useState<HomeViewState | undefined>();
  const drawer = useDrawer();
  const main = useRef<HTMLDivElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = "Triya Board";
  }, []);

  const library = state.status === "ready" ? state.library : undefined;
  // The view is set up once the remembered one has been read, before the first listing shows.
  const current = view ?? (library ? initialHomeView(homeView) : undefined);

  const terms = useMemo(() => searchTerms(query), [query]);
  const hits = useMemo(
    () => (library && terms.length > 0 ? searchBoards(library.boards, query) : null),
    [library, query, terms],
  );

  const change = useCallback(
    (next: HomeViewState) => {
      setView(next);
      keepHomeView(next, library?.storage);
    },
    [library],
  );

  // A project or folder that has gone (to the Trash, or in another window) leaves Recent shown.
  const place = current?.place;
  useEffect(() => {
    if (!library || !current || !place) return;
    const gone =
      (place.kind === "project" && !library.projects.some((p) => p.id === place.id)) ||
      (place.kind === "folder" && !library.folders.some((f) => f.id === place.id));
    if (gone) change({ ...current, place: RECENT_PLACE });
  }, [library, current, place, change]);

  // Coming back from a board finds the main pane where it was left (UI-18).
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (restored.current || !library || !current || !main.current) return;
    restored.current = true;
    const top = keptScrollFor(current.place);
    if (top !== undefined) main.current.scrollTop = top;
  }, [library, current]);
  useEffect(() => {
    const pane = main.current;
    if (!pane || !place) return;
    const remember = () => keepScroll(place, pane.scrollTop);
    pane.addEventListener("scroll", remember, { passive: true });
    return () => pane.removeEventListener("scroll", remember);
  }, [place]);

  if (state.status === "loading" || (library && !current)) {
    // Nothing is drawn while storage is read: on a first launch the canvas replaces this at once.
    return <main className="tb-home" aria-busy="true" />;
  }
  if (state.status === "failed" || !library || !current) {
    return <StorageProblem error={state.status === "failed" ? state.error : undefined} />;
  }

  const { storage } = library;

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

  const showPlace = (next: CollectionPlace) => {
    setQuery("");
    change({ ...current, place: next, filter: "all" });
    if (main.current) main.current.scrollTop = 0;
  };

  return (
    <main
      className="tb-home"
      data-testid="home"
      data-drawer={drawer.open ? "open" : "closed"}
      style={{ "--tb-home-pane": `${current.paneWidth}px` } as CSSProperties}
    >
      <HomeHeader
        query={query}
        onQuery={setQuery}
        onOpenFile={() => filePicker.current?.click()}
        onQuickSketch={onQuickSketch}
        canInstall={canInstall}
        themeChoice={themeChoice}
        onChooseTheme={onChooseTheme}
        drawerOpen={drawer.open}
        onToggleDrawer={drawer.toggle}
      />
      <input
        ref={filePicker}
        type="file"
        multiple
        hidden
        data-testid="open-file-input"
        aria-label="Open an Excalidraw file"
        onChange={pickFiles}
      />

      <div className="tb-home__body">
        <nav
          id="tb-home-nav"
          className="tb-home__nav"
          aria-label="Boards and projects"
          data-testid="home-nav"
        >
          <NavPlaces
            place={hits ? null : current.place}
            recentCount={Math.min(RECENT_BOARDS_SHOWN, library.boards.length)}
            allCount={library.boards.length}
            onPlace={(next) => {
              showPlace(next);
              sendExplorerCommand({ type: "select", item: null });
            }}
          />
          <div className="tb-home__tree" data-testid="home-tree">
            <Explorer
              data={library}
              collapsed={collapsed}
              setCollapsed={setCollapsed}
              reload={reload}
              onOpenBoard={(boardId) => navigate(`/b/${boardId}`)}
              onExport={exportItem}
              onPick={(item) => {
                if (item.kind === "project" || item.kind === "folder") {
                  showPlace({ kind: item.kind, id: item.id });
                }
              }}
            />
          </div>
          <div className="tb-home__nav-foot">
            <TrashLink count={library.trashCount} />
            <BackupStatus />
          </div>
        </nav>
        <PaneSplitter
          width={current.paneWidth}
          onResize={(paneWidth) => setView({ ...current, paneWidth })}
          onResized={(paneWidth) => change({ ...current, paneWidth })}
        />
        <div ref={main} className="tb-home__main" data-testid="home-main">
          <Collection
            library={library}
            state={current}
            onState={change}
            terms={terms}
            hits={hits}
            query={query}
            onQuickSketch={onQuickSketch}
          />
        </div>
      </div>

      <BackupHost storage={storage} refreshKey={library} />
      <ThumbnailBackfill storage={storage} />
    </main>
  );
}
