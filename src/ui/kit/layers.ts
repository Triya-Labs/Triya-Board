/**
 * The overlays that are open, newest last: menus, popovers, dialogs (REDESIGN.md §5.4).
 *
 * Escape closes the newest one, wherever the keyboard is: inside it, on the page behind it, or
 * nowhere at all. That fixes audit B's Move dialog, where every control was disabled, focus
 * fell to the page and Escape did nothing. One listener on the window, in the capture phase,
 * so the canvas underneath never sees an Escape meant for an overlay.
 */
export interface Layer {
  /** The overlay's element, to tell where the keyboard is. */
  readonly element: () => HTMLElement | null;
  readonly onEscape: () => void;
  /** The control that opened the overlay, to give the keyboard back to when it closes. */
  readonly opener: HTMLElement | null;
}

const layers: Layer[] = [];

function onKeyDown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
  const top = layers[layers.length - 1];
  if (!top) return;
  event.preventDefault();
  event.stopPropagation();
  top.onEscape();
}

/** Puts an overlay on top. Returns the function that takes it off again. */
export function pushLayer(layer: Layer): () => void {
  layers.push(layer);
  if (layers.length === 1) window.addEventListener("keydown", onKeyDown, true);
  return () => {
    const index = layers.indexOf(layer);
    if (index !== -1) layers.splice(index, 1);
    if (layers.length === 0) window.removeEventListener("keydown", onKeyDown, true);
  };
}

/** How many overlays are open; for the tests. */
export function openLayerCount(): number {
  return layers.length;
}

/**
 * The control to give the keyboard back to when an overlay closes: the one that opened it, or,
 * when that has gone (it was inside an overlay that closed in the meantime), the one that
 * opened that overlay.
 */
export function openerFor(active: Element | null): {
  readonly opener: HTMLElement | null;
  readonly fallback: HTMLElement | null;
} {
  const opener = active instanceof HTMLElement && active !== document.body ? active : null;
  const holder = opener ? layers.find((layer) => layer.element()?.contains(opener)) : undefined;
  return { opener, fallback: holder?.opener ?? null };
}

/**
 * Gives the keyboard back to whichever of the two is still on the page, when the closed overlay
 * left it nowhere. When something else has the keyboard already (the dialog that replaced this
 * one, or the control the user pressed outside a popover), it stays there.
 */
export function restoreFocus(saved: ReturnType<typeof openerFor>): void {
  const active = document.activeElement;
  if (active && active !== document.body && active.isConnected) return;
  for (const target of [saved.opener, saved.fallback]) {
    if (target?.isConnected) {
      target.focus({ preventScroll: true });
      return;
    }
  }
}
