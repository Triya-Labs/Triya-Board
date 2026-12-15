import { describe, expect, it } from "vitest";
import { pickPersistedAppState } from "./appState";
import { isStyleMode, styleAppState, styleModeOf, toggleStyleMode } from "./style";

describe("style modes (CAN-2)", () => {
  it("clean means no roughness, sharp corners and the clean font", () => {
    expect(styleAppState("clean")).toEqual({
      currentItemRoughness: 0,
      currentItemFontFamily: 6,
      currentItemRoundness: "sharp",
    });
  });

  it("hand-drawn means Excalidraw's sketchy look, with round corners", () => {
    expect(styleAppState("hand-drawn")).toEqual({
      currentItemRoughness: 1,
      currentItemFontFamily: 5,
      currentItemRoundness: "round",
    });
  });

  it("reads the mode back from app state", () => {
    expect(styleModeOf(styleAppState("clean"))).toBe("clean");
    expect(styleModeOf(styleAppState("hand-drawn"))).toBe("hand-drawn");
    // Excalidraw's "cartoonist" sloppiness is still hand-drawn.
    expect(styleModeOf({ currentItemRoughness: 2 })).toBe("hand-drawn");
  });

  it("toggles and validates", () => {
    expect(toggleStyleMode("clean")).toBe("hand-drawn");
    expect(toggleStyleMode("hand-drawn")).toBe("clean");
    expect(isStyleMode("clean")).toBe(true);
    expect(isStyleMode("sketchy")).toBe(false);
  });
});

describe("pickPersistedAppState", () => {
  it("keeps only the allow-listed keys", () => {
    const picked = pickPersistedAppState({
      viewBackgroundColor: "#ffffff",
      currentItemRoughness: 0,
      scrollX: 12,
      scrollY: -4,
      zoom: { value: 1.5 },
      selectedElementIds: { a: true },
      openMenu: "canvas",
      collaborators: new Map(),
      activeTool: { type: "rectangle" },
    });
    expect(picked).toEqual({
      viewBackgroundColor: "#ffffff",
      currentItemRoughness: 0,
      scrollX: 12,
      scrollY: -4,
      zoom: { value: 1.5 },
    });
  });

  it("falls back to 100 % for a broken zoom", () => {
    expect(pickPersistedAppState({ zoom: { value: Number.NaN } })).toEqual({ zoom: { value: 1 } });
  });
});
