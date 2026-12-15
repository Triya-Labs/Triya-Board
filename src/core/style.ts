import type { PersistedAppState } from "./model";

/**
 * The drawing style new shapes get (CAN-2). "Clean" is the default: straight lines and a clean
 * font. "Hand-drawn" is Excalidraw's own sketchy look.
 */
export type StyleMode = "clean" | "hand-drawn";

export const DEFAULT_STYLE_MODE: StyleMode = "clean";

export function isStyleMode(value: unknown): value is StyleMode {
  return value === "clean" || value === "hand-drawn";
}

/**
 * Excalidraw's numbers for roughness and fonts. They are part of its file format; a unit test in
 * `src/excalidraw` checks the font numbers against the installed library.
 */
export const ROUGHNESS_CLEAN = 0;
export const ROUGHNESS_HAND_DRAWN = 1;
export const FONT_FAMILY_CLEAN = 6; // Nunito
export const FONT_FAMILY_HAND_DRAWN = 5; // Excalifont

/**
 * The style settings a mode stands for, as app state for the canvas: sloppiness, corners and
 * font. Clean is architect lines, sharp corners and Nunito; hand-drawn is Excalidraw's sketchy
 * artist lines, round corners and Excalifont (DECISIONS D-112).
 */
export function styleAppState(
  mode: StyleMode,
): Required<
  Pick<PersistedAppState, "currentItemRoughness" | "currentItemFontFamily" | "currentItemRoundness">
> {
  return mode === "clean"
    ? {
        currentItemRoughness: ROUGHNESS_CLEAN,
        currentItemFontFamily: FONT_FAMILY_CLEAN,
        currentItemRoundness: "sharp",
      }
    : {
        currentItemRoughness: ROUGHNESS_HAND_DRAWN,
        currentItemFontFamily: FONT_FAMILY_HAND_DRAWN,
        currentItemRoundness: "round",
      };
}

/**
 * The mode an app state is in. Roughness decides: the user can also change it in Excalidraw's own
 * panel, and any sketchy setting counts as hand-drawn.
 */
export function styleModeOf(appState: Pick<PersistedAppState, "currentItemRoughness">): StyleMode {
  const roughness = appState.currentItemRoughness;
  return roughness === undefined || roughness > ROUGHNESS_CLEAN ? "hand-drawn" : "clean";
}

export function toggleStyleMode(mode: StyleMode): StyleMode {
  return mode === "clean" ? "hand-drawn" : "clean";
}
