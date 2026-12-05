import { create } from "zustand";
import type { Theme } from "@/core/theme";
import { resolveInitialTheme, toggleTheme } from "@/core/theme";

interface ThemeState {
  readonly theme: Theme;
  readonly toggle: () => void;
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

/**
 * The screen theme. UI state only: it is kept in memory for now and will be remembered in the
 * settings table once storage exists (Phase 1).
 */
export const useThemeStore = create<ThemeState>((set) => ({
  theme: resolveInitialTheme(undefined, systemPrefersDark()),
  toggle: () => set((state) => ({ theme: toggleTheme(state.theme) })),
}));
