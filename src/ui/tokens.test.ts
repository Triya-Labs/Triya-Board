import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIELD_HEIGHT_PX, MIN_POINTER_TARGET_PX, MIN_TOUCH_TARGET_PX } from "@/core/limits";

/*
 * The token file (UI-1, UI-21): bound to Excalidraw's own variables, and readable in both themes.
 */
const tokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const excalidraw = readFileSync(
  new URL("../../node_modules/@excalidraw/excalidraw/dist/prod/index.css", import.meta.url),
  "utf8",
);

/** The declarations of the first rule whose selector is exactly `selector`. */
function block(selector: string): Map<string, string> {
  const start = tokens.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`No rule for ${selector}`);
  const body = tokens.slice(tokens.indexOf("{", start) + 1, tokens.indexOf("\n}", start));
  const values = new Map<string, string>();
  for (const match of body
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    values.set(match[1] ?? "", (match[2] ?? "").trim());
  }
  return values;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

const light = block(":root");
const dark = new Map([...light, ...block(':root[data-theme="dark"]')]);

describe("design tokens", () => {
  it("reads only variables that Excalidraw 0.18.1 defines (UI-1)", () => {
    const bound = block(".excalidraw");
    expect(bound.size).toBeGreaterThan(10);
    for (const [token, value] of bound) {
      for (const read of value.matchAll(/var\((--[\w-]+)/g)) {
        const name = read[1] ?? "";
        if (name.startsWith("--tb-")) continue;
        expect(excalidraw, `${token} reads ${name}`).toContain(`${name}:`);
      }
    }
  });

  it("uses Excalidraw's own values outside the canvas too", () => {
    expect(light.get("--tb-accent")).toBe("#6965db");
    expect(light.get("--tb-island-bg")).toBe("#ffffff");
    expect(dark.get("--tb-island-bg")).toBe("#232329");
    expect(dark.get("--tb-accent")).toBe("#a8a5ff");
    expect(light.get("--tb-radius-sm")).toBe("8px");
    expect(light.get("--tb-font")).toMatch(/^Assistant,/);
    expect(excalidraw).toContain("--island-bg-color: #232329");
    expect(excalidraw).toContain("--color-primary: #6965db");
  });

  it.each([
    ["light", light],
    ["dark", dark],
  ])("meets WCAG AA for text in the %s theme (UI-21)", (_theme, values) => {
    const get = (name: string) => {
      const value = values.get(name);
      if (!value?.match(/^#[0-9a-f]{6}$/))
        throw new Error(`${name} is not a plain colour: ${value}`);
      return value;
    };
    const surfaces = ["--tb-bg", "--tb-island-bg", "--tb-surface"];
    for (const text of [
      "--tb-text",
      "--tb-text-muted",
      "--tb-ok",
      "--tb-attention",
      "--tb-danger",
      "--tb-accent-text",
    ]) {
      for (const surface of surfaces) {
        expect(contrast(get(text), get(surface)), `${text} on ${surface}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
    expect(
      contrast(get("--tb-on-accent"), get("--tb-accent")),
      "primary button",
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(get("--tb-selected-fg"), get("--tb-selected-bg")),
      "selected",
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(get("--tb-attention"), get("--tb-attention-bg")),
      "attention",
    ).toBeGreaterThanOrEqual(4.5);
    expect(contrast(get("--tb-danger"), get("--tb-danger-bg")), "danger").toBeGreaterThanOrEqual(
      4.5,
    );
    expect(
      contrast(get("--tb-on-danger"), get("--tb-danger-solid")),
      "danger button",
    ).toBeGreaterThanOrEqual(4.5);
    // Control outlines: 3:1 (WCAG 1.4.11).
    for (const surface of surfaces) {
      expect(
        contrast(get("--tb-border-strong"), get(surface)),
        `outline on ${surface}`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it("sizes controls as limits.ts says: 36 px with a mouse, 40 px fields, 44 px by touch (UI-3)", () => {
    expect(light.get("--tb-control-h")).toBe(`${MIN_POINTER_TARGET_PX}px`);
    expect(light.get("--tb-field-h")).toBe(`${FIELD_HEIGHT_PX}px`);
    const coarse = tokens.slice(tokens.indexOf("@media (pointer: coarse)"));
    expect(coarse).toMatch(new RegExp(`--tb-control-h: ${MIN_TOUCH_TARGET_PX}px`));
    expect(coarse).toMatch(new RegExp(`--tb-field-h: ${MIN_TOUCH_TARGET_PX}px`));
  });
});
