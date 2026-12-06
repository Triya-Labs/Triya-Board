import { useEffect, useState } from "react";
import { Redirect, Route, Switch, useSearch } from "wouter";
import { TRASH_EXPIRY_CHECK_INTERVAL_MS } from "@/core/limits";
import { EditorScreen, firstLaunchBoardId } from "@/features/board";
import { hasLaunchedBefore, openStorage, requestPersistentStorage } from "@/storage";
import { Notices } from "@/ui/Notices";
import { startup } from "@/ui/startupSignal";
import { loadRememberedTheme, useThemeStore } from "@/ui/themeStore";
import { LazyScreen } from "./LazyScreen";
import { PhoneNotice } from "./PhoneNotice";
import { QuickSketchAction, wantsQuickSketch } from "./QuickSketchAction";
import { loadHome, loadRevisions, loadTrash } from "./screenLoaders";
import { UpdatePrompt } from "./UpdatePrompt";
import { useDroppedFiles } from "./useDroppedFiles";
import { useIsPhone } from "./useIsPhone";
import { useQuickSketch } from "./useQuickSketch";

const loadHomeScreen = () => loadHome().then((home) => home.HomeScreen);
const loadTrashScreen = () => loadTrash().then((trash) => trash.TrashScreen);
const loadRevisionScreen = () => loadRevisions().then((revisions) => revisions.RevisionScreen);
const NO_PROPS = {};

/** Removes what has been in the Trash for its full 30 days (TRASH-2). */
function removeExpiredTrash(): void {
  openStorage()
    .then((storage) => storage.trash.purgeExpired())
    .catch((error: unknown) => {
      console.error("Expired Trash items could not be removed", error);
    });
}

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
    // Asked once start-up is over; the answer changes nothing the user sees (ARCHITECTURE §5.1).
    void startup.settled.then(() => requestPersistentStorage());
    // The Trash is checked once start-up is over, and then daily for as long as the app is open.
    void startup.settled.then(removeExpiredTrash);
    const daily = window.setInterval(removeExpiredTrash, TRASH_EXPIRY_CHECK_INTERVAL_MS);
    return () => window.clearInterval(daily);
  }, [hasBeenLargeEnough]);

  return (
    <>
      {hasBeenLargeEnough ? <Screens /> : null}
      {hasBeenLargeEnough ? <Notices /> : null}
      {isPhone ? <PhoneNotice /> : null}
      <UpdatePrompt />
    </>
  );
}

/** The routes (ARCHITECTURE §11). */
function Screens() {
  const quickSketch = useQuickSketch();
  const search = useSearch();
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
          <QuickSketchAction />
        ) : (
          <LazyScreen load={loadHomeScreen} props={{ onQuickSketch: quickSketch }} />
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
