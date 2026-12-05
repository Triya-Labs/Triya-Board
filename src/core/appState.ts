import type { PersistedAppState } from "./model";

/**
 * The app-state keys saved with a draft (ARCHITECTURE §5.3). An allow-list, so that a future
 * Excalidraw version cannot make session state leak into storage unnoticed.
 */
export const PERSISTED_APP_STATE_KEYS = [
  "viewBackgroundColor",
  "gridModeEnabled",
  "gridSize",
  "gridStep",
  "scrollX",
  "scrollY",
  "zoom",
  "currentItemStrokeColor",
  "currentItemBackgroundColor",
  "currentItemFillStyle",
  "currentItemStrokeWidth",
  "currentItemStrokeStyle",
  "currentItemRoughness",
  "currentItemOpacity",
  "currentItemFontFamily",
  "currentItemFontSize",
  "currentItemTextAlign",
  "currentItemStartArrowhead",
  "currentItemEndArrowhead",
  "currentItemRoundness",
  "currentItemArrowType",
] as const satisfies readonly (keyof PersistedAppState)[];

/** Picks the saved subset out of a full app state. Unknown and undefined keys are dropped. */
export function pickPersistedAppState(
  appState: Readonly<Record<string, unknown>>,
): PersistedAppState {
  const picked: Record<string, unknown> = {};
  for (const key of PERSISTED_APP_STATE_KEYS) {
    const value = appState[key];
    if (value === undefined) continue;
    // Zoom is a branded object in Excalidraw; only its number is kept.
    picked[key] = key === "zoom" ? { value: zoomValue(value) } : value;
  }
  return picked as PersistedAppState;
}

function zoomValue(zoom: unknown): number {
  if (typeof zoom === "object" && zoom !== null && "value" in zoom) {
    const value = (zoom as { value: unknown }).value;
    if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  }
  return 1;
}
