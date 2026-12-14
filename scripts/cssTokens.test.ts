import { describe, expect, it } from "vitest";
import { checkCss } from "./cssTokens.ts";

const reasons = (css: string) => checkCss(css).map((v) => `${v.line} ${v.property} ${v.reason}`);

describe("checkCss (UI-1)", () => {
  it("finds colours, fonts and px radii written as literals", () => {
    const css = [
      ".a {",
      "  color: #c62828;",
      "  background: rgb(0 0 0 / 35%);",
      "  border-color: hsl(240 8% 15%);",
      "  outline-color: white;",
      "  font-family: Arial, sans-serif;",
      "  font: 600 14px Assistant;",
      "  border-radius: 4px;",
      "  border-top-left-radius: calc(var(--tb-radius) - 2px);",
      "}",
    ].join("\n");
    expect(reasons(css)).toEqual([
      "2 color hex colour",
      "3 background colour function",
      "4 border-color colour function",
      "5 outline-color named colour",
      "6 font-family font family",
      "7 font font shorthand",
      "8 border-radius px border radius",
      "9 border-top-left-radius px border radius",
    ]);
  });

  it("allows tokens, Excalidraw's variables, keywords and selectors that look like colours", () => {
    const css = [
      "#root .excalidraw .x:hover,",
      "@media (max-width: 900px) {",
      "  .b { color: var(--tb-text); background: var(--color-surface-low); }",
      "}",
      ".c { border: 1px solid transparent; color: currentColor; font: inherit; }",
      ".d { font-family: var(--tb-font); border-radius: 50%; border-radius: 0; }",
      ".e { border-radius: var(--tb-radius-sm); box-shadow: var(--tb-island-shadow); }",
      "/* a comment with #c62828 and rgb(0 0 0) is fine */",
      ".f { grid-template-areas: 'white'; }",
    ].join("\n");
    expect(reasons(css)).toEqual([]);
  });

  it("counts a literal hidden in a var() fallback", () => {
    expect(reasons(".a { color: var(--x, #ffffff); }")).toEqual(["1 color hex colour"]);
  });

  it("reports the line of each declaration", () => {
    expect(checkCss("\n\n.a {\n  color: red;\n}")[0]?.line).toBe(4);
  });
});
