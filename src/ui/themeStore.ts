import { create } from "zustand";
import type { Theme, ThemeChoice } from "@/core/theme";
import {
  isThemeChoice,
  resolveInitialTheme,
  resolveTheme,
  THEME_COPY_KEY,
  toggleTheme,
} from "@/core/theme";
import { openStorage } from "@/storage";

interface ThemeState {
  /** The theme on screen. */
  readonly theme: Theme;
  /** What the person chose: a theme, or the system's (UI-18). */
  readonly choice: ThemeChoice;
  readonly toggle: () => void;
  readonly choose: (choice: ThemeChoice) => void;
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

function systemPrefersDark(): boolean {
  return window.matchMedia?.(DARK_QUERY).matches ?? false;
}

/** The copy of the remembered theme that public/theme.js applies before the first paint. */
function readCopy(): unknown {
  try {
    return window.localStorage.getItem(THEME_COPY_KEY);
  } catch {
    return undefined;
  }
}

function writeCopy(theme: ThemeChoice | undefined): void {
  try {
    if (theme) window.localStorage.setItem(THEME_COPY_KEY, theme);
    else window.localStorage.removeItem(THEME_COPY_KEY);
  } catch {
    // Without local storage the theme is applied once storage has opened, as before.
  }
}

function remember(theme: ThemeChoice): void {
  writeCopy(theme);
  openStorage()
    .then((storage) => storage.settings.set("theme", theme))
    .catch((error: unknown) => {
      console.error("The theme could not be remembered", error);
    });
}

/**
 * The screen theme. It starts from the copy of the user's last choice, which the entry page has
 * already applied, or else as the system prefers; `loadRememberedTheme()` then applies the
 * choice kept in the settings table, which is the truth.
 */
export const useThemeStore = create<ThemeState>((set, get) => {
  const copy = readCopy();
  const apply = (choice: ThemeChoice) => {
    set({ choice, theme: resolveTheme(choice, systemPrefersDark()) });
    remember(choice);
  };
  return {
    theme: resolveInitialTheme(copy, systemPrefersDark()),
    choice: isThemeChoice(copy) ? copy : "system",
    toggle: () => apply(toggleTheme(get().theme)),
    choose: apply,
  };
});

// "System" follows the operating system while the app is open. Only the screen theme changes:
// nothing is remembered, since the choice itself is the same.
window.matchMedia?.(DARK_QUERY).addEventListener?.("change", (event) => {
  if (useThemeStore.getState().choice === "system") {
    useThemeStore.setState({ theme: event.matches ? "dark" : "light" });
  }
});

/** Applies the remembered theme, if there is one. Call once storage may be opened. */
export function loadRememberedTheme(): void {
  openStorage()
    .then((storage) => storage.settings.get("theme"))
    .then((remembered) => {
      if (isThemeChoice(remembered)) {
        useThemeStore.setState({
          choice: remembered,
          theme: resolveTheme(remembered, systemPrefersDark()),
        });
        writeCopy(remembered);
      } else {
        writeCopy(undefined);
      }
    })
    .catch(() => {
      // Storage trouble is reported by the screen that needs storage.
    });
}
