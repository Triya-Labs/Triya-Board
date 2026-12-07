/** The address the installed app's "New quick sketch" shortcut opens (HOME-4). */
export const QUICK_SKETCH_ACTION = "quick-sketch";

/** True when the address asks for a quick sketch: `/?action=quick-sketch`. */
export function wantsQuickSketch(search: string): boolean {
  return new URLSearchParams(search).get("action") === QUICK_SKETCH_ACTION;
}
