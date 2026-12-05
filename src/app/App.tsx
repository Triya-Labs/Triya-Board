import { useEffect, useState } from "react";
import { Redirect, Route, Switch } from "wouter";
import { EditorScreen } from "@/features/board";
import { useThemeStore } from "@/ui/themeStore";
import { PhoneNotice } from "./PhoneNotice";
import { UpdatePrompt } from "./UpdatePrompt";
import { useIsPhone } from "./useIsPhone";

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

  return (
    <>
      {hasBeenLargeEnough ? (
        <Switch>
          <Route path="/" component={EditorScreen} />
          <Route>
            <Redirect to="/" replace />
          </Route>
        </Switch>
      ) : null}
      {isPhone ? <PhoneNotice /> : null}
      <UpdatePrompt />
    </>
  );
}
