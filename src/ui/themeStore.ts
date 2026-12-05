import { create } from "zustand";
import type { Theme } from "@/core/theme";
import { isTheme, resolveInitialTheme, toggleTheme } from "@/core/theme";
import { openStorage } from "@/storage";

interface ThemeState {
  readonly theme: Theme;
  readonly toggle: () => void;
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

function remember(theme: Theme): void {
  openStorage()
    .then((storage) => storage.settings.set("theme", theme))
    .catch((error: unknown) => {
      console.error("The theme could not be remembered", error);
    });
}

/**
 * The screen theme. It starts as the system prefers; `loadRememberedTheme()` then applies the
 * choice the user made last time, which is kept in the settings table.
 */
export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: resolveInitialTheme(undefined, systemPrefersDark()),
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
      if (isTheme(remembered)) useThemeStore.setState({ theme: remembered });
    })
    .catch(() => {
      // Storage trouble is reported by the screen that needs storage.
    });
}
