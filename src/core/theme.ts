/** Screen theme. It never affects PDFs, which are always light on white (CAN-3). */
export type Theme = "light" | "dark";

/**
 * Where a copy of the remembered theme is kept outside the database (local storage), for
 * public/theme.js to apply before the first paint (UI-20).
 */
export const THEME_COPY_KEY = "triya:theme";

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

/**
 * The theme to start with: the user's remembered choice when there is one, otherwise what the
 * operating system prefers.
 */
export function resolveInitialTheme(remembered: unknown, systemPrefersDark: boolean): Theme {
  if (isTheme(remembered)) {
    return remembered;
  }
  return systemPrefersDark ? "dark" : "light";
}

export function toggleTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}
