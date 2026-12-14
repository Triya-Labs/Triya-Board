import { create } from "zustand";
import type { Theme } from "@/core/theme";
import { isTheme, resolveInitialTheme, THEME_COPY_KEY, toggleTheme } from "@/core/theme";
import { openStorage } from "@/storage";

interface ThemeState {
  readonly theme: Theme;
  readonly toggle: () => void;
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

/** The copy of the remembered theme that public/theme.js applies before the first paint. */
function readCopy(): unknown {
  try {
    return window.localStorage.getItem(THEME_COPY_KEY);
  } catch {
    return undefined;
  }
}

function writeCopy(theme: Theme | undefined): void {
  try {
    if (theme) window.localStorage.setItem(THEME_COPY_KEY, theme);
    else window.localStorage.removeItem(THEME_COPY_KEY);
  } catch {
    // Without local storage the theme is applied once storage has opened, as before.
  }
}

function remember(theme: Theme): void {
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
export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: resolveInitialTheme(readCopy(), systemPrefersDark()),
  toggle: () => {
    const theme = toggleTheme(get().theme);
    set({ theme });
    remember(theme);
  },
}));

/** Applies the remembered theme, if there is one. Call once storage may be opened. */
export function loadRememberedTheme(): void {
  openStorage()
    .then((storage) => storage.settings.get("theme"))
    .then((remembered) => {
      if (isTheme(remembered)) {
        useThemeStore.setState({ theme: remembered });
        writeCopy(remembered);
      } else {
        writeCopy(undefined);
      }
    })
    .catch(() => {
      // Storage trouble is reported by the screen that needs storage.
    });
}
