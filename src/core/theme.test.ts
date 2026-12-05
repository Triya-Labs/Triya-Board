import { describe, expect, it } from "vitest";
import { isTheme, resolveInitialTheme, toggleTheme } from "./theme";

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
