import type { ComponentType } from "react";
import { useEffect, useState } from "react";
import { Redirect, Route, Switch, useSearch } from "wouter";
import { EditorScreen, firstLaunchBoardId } from "@/features/board";
import { hasLaunchedBefore } from "@/storage";
import { OPEN_ABOUT_EVENT } from "@/ui/appEvents";
import { Notices } from "@/ui/Notices";
import { startup } from "@/ui/startupSignal";
import { loadRememberedTheme, useThemeStore } from "@/ui/themeStore";
import type { BackgroundProps } from "./background";
import { LazyScreen } from "./LazyScreen";
import { wantsQuickSketch } from "./quickSketchAddress";
import { loadHome, loadRevisions, loadTrash } from "./screenLoaders";
import { useDroppedFiles } from "./useDroppedFiles";
import { useIsPhone } from "./useIsPhone";
import { useQuickSketch } from "./useQuickSketch";

const loadHomeScreen = () => loadHome().then((home) => home.HomeScreen);
const loadTrashScreen = () => loadTrash().then((trash) => trash.TrashScreen);
const loadRevisionScreen = () => loadRevisions().then((revisions) => revisions.RevisionScreen);
// Only a phone shows the notice, and only the app icon's shortcut the quick sketch action, so
// neither is part of the app shell.
const loadPhoneNotice = () => import("./PhoneNotice").then((notice) => notice.PhoneNotice);
const loadQuickSketchAction = () =>
  import("./QuickSketchAction").then((action) => action.QuickSketchAction);
const NO_PROPS = {};

export function App() {
  const theme = useThemeStore((state) => state.theme);
  const isPhone = useIsPhone();
  // The app is mounted the first time the viewport is big enough and then stays mounted, so
  // shrinking a window for a moment covers the app with the notice instead of discarding work.
  const [hasBeenLargeEnough, setHasBeenLargeEnough] = useState(!isPhone);

  useEffect(() => {
    if (!isPhone) {
      setHasBeenLargeEnough(true);
    }
  }, [isPhone]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    // A phone only ever shows the notice and never opens storage.
    if (!hasBeenLargeEnough) return;
    // A first launch has no remembered theme, so it does not open storage for one during start-up.
    // It still looks afterwards, in case the launch hint was lost and there is one after all.
    if (hasLaunchedBefore()) loadRememberedTheme();
    else void startup.settled.then(loadRememberedTheme);
  }, [hasBeenLargeEnough]);

  return (
    <>
      {hasBeenLargeEnough ? <Screens /> : null}
      {hasBeenLargeEnough ? <Notices /> : null}
      {isPhone ? <LazyScreen load={loadPhoneNotice} props={NO_PROPS} /> : null}
      <BackgroundServices withStorage={hasBeenLargeEnough} />
    </>
  );
}

/**
 * The service worker with its update prompt, the About panel, and the chores that wait until
 * start-up is over. They are a download of their own, made once start-up is over (or at once when
 * About is asked for), so that the app shell stays small (PERF-1).
 */
function BackgroundServices({ withStorage }: { readonly withStorage: boolean }) {
  const [Background, setBackground] = useState<ComponentType<BackgroundProps>>();
  const [aboutOpen, setAboutOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let loading = false;
    const load = () => {
      if (loading) return;
      loading = true;
      import("./background").then(
        // A component is a function, so it must be wrapped or React would call it.
        (module) => {
          if (!cancelled) setBackground(() => module.Background);
        },
        (error: unknown) => {
          loading = false;
          console.error("Background services could not be loaded", error);
        },
      );
    };
    const showAbout = () => {
      setAboutOpen(true);
      load();
    };
    void startup.settled.then(load);
    window.addEventListener(OPEN_ABOUT_EVENT, showAbout);
    return () => {
      cancelled = true;
      window.removeEventListener(OPEN_ABOUT_EVENT, showAbout);
    };
  }, []);

  return Background ? (
    <Background
      withStorage={withStorage}
      aboutOpen={aboutOpen}
      onCloseAbout={() => setAboutOpen(false)}
    />
  ) : null;
}

/** The routes (ARCHITECTURE §11). */
function Screens() {
  const quickSketch = useQuickSketch();
  const search = useSearch();
  // Home offers Light, Dark and System (UI-18). Passed down, so that Home's chunk does not share
  // the theme store's and the app shell keeps its chunks as they are.
  const themeChoice = useThemeStore((state) => state.choice);
  const chooseTheme = useThemeStore((state) => state.choose);
  useDroppedFiles();
  // On a first launch there is nothing to list, so the app opens a blank board at once (HOME-3).
  const firstBoardId = firstLaunchBoardId();
  return (
    <Switch>
      <Route path="/">
        {firstBoardId !== undefined ? (
          // Keyed: without it React would reuse the fallback's redirect below, which has already
          // fired, when an unknown address leads here. A first launch from the app icon's
          // shortcut ends here too: the first board is the new quick sketch.
          <Redirect key="first-board" to={`/b/${firstBoardId}`} replace />
        ) : wantsQuickSketch(search) ? (
          // The installed app's "New quick sketch" shortcut (HOME-4).
          <LazyScreen load={loadQuickSketchAction} props={NO_PROPS} />
        ) : (
          <LazyScreen
            load={loadHomeScreen}
            props={{ onQuickSketch: quickSketch, themeChoice, onChooseTheme: chooseTheme }}
          />
        )}
      </Route>
      <Route path="/trash">
        <LazyScreen load={loadTrashScreen} props={NO_PROPS} />
      </Route>
      <Route path="/b/:boardId/r/:revisionId">
        {/* An issued revision, read-only (REV-7). */}
        {(params) => <LazyScreen load={loadRevisionScreen} props={params} />}
      </Route>
      <Route path="/b/:boardId">
        {(params) => (
          <EditorScreen key={params.boardId} boardId={params.boardId} onQuickSketch={quickSketch} />
        )}
      </Route>
      <Route>
        <Redirect key="unknown-address" to="/" replace />
      </Route>
    </Switch>
  );
}
