import { useEffect, useState } from "react";
import { Redirect, Route, Switch } from "wouter";
import { EditorScreen, firstLaunchBoardId } from "@/features/board";
import { HomeScreen } from "@/features/home";
import { hasLaunchedBefore, requestPersistentStorage } from "@/storage";
import { startup } from "@/ui/startupSignal";
import { loadRememberedTheme, useThemeStore } from "@/ui/themeStore";
import { PhoneNotice } from "./PhoneNotice";
import { UpdatePrompt } from "./UpdatePrompt";
import { useIsPhone } from "./useIsPhone";
import { useQuickSketch } from "./useQuickSketch";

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
  }, [hasBeenLargeEnough]);

  return (
    <>
      {hasBeenLargeEnough ? <Screens /> : null}
      {isPhone ? <PhoneNotice /> : null}
      <UpdatePrompt />
    </>
  );
}

/** The routes (ARCHITECTURE §11). */
function Screens() {
  const quickSketch = useQuickSketch();
  // On a first launch there is nothing to list, so the app opens a blank board at once (HOME-3).
  const firstBoardId = firstLaunchBoardId();
  return (
    <Switch>
      <Route path="/">
        {firstBoardId === undefined ? (
          <HomeScreen onQuickSketch={quickSketch} />
        ) : (
          // Keyed: without it React would reuse the fallback's redirect below, which has already
          // fired, when an unknown address leads here.
          <Redirect key="first-board" to={`/b/${firstBoardId}`} replace />
        )}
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
