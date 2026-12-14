import { describe, expect, it } from "vitest";
import { isTheme, isThemeChoice, resolveInitialTheme, resolveTheme, toggleTheme } from "./theme";

describe("theme (CAN-3)", () => {
  it("prefers the remembered choice over the system setting", () => {
    expect(resolveInitialTheme("light", true)).toBe("light");
    expect(resolveInitialTheme("dark", false)).toBe("dark");
  });

  it("falls back to the system setting when nothing valid is remembered", () => {
    expect(resolveInitialTheme(undefined, true)).toBe("dark");
    expect(resolveInitialTheme(null, false)).toBe("light");
    expect(resolveInitialTheme("sepia", false)).toBe("light");
    expect(resolveInitialTheme(1, true)).toBe("dark");
  });

  it("toggles between the two themes", () => {
    expect(toggleTheme("light")).toBe("dark");
    expect(toggleTheme("dark")).toBe("light");
  });

  it("recognises only the two themes", () => {
    expect(isTheme("light")).toBe(true);
    expect(isTheme("dark")).toBe(true);
    expect(isTheme("")).toBe(false);
    expect(isTheme({})).toBe(false);
  });
});

describe("theme choice (UI-18)", () => {
  it("follows the system only when the choice is system", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("recognises the two themes and system", () => {
    expect(isThemeChoice("system")).toBe(true);
    expect(isThemeChoice("dark")).toBe(true);
    expect(isThemeChoice("auto")).toBe(false);
  });
});
