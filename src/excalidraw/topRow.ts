/**
 * The room Excalidraw's top row leaves free on its left: from its menu button to its drawing
 * toolbar (REDESIGN.md §5.3). The document island lives there (UI-5) and must never reach the
 * toolbar, which Excalidraw centres in whatever width the canvas has: it moves when the sidebar
 * is docked, and it is not there at all in view mode.
 *
 * Excalidraw has no render prop for this place, so the room is measured from its stable class
 * names, as lockdown.css styles them. Nothing here runs while the pointer moves: only when the
 * canvas's layer changes size and when the caller asks.
 */

/** The free stretch of the top row, in window pixels. */
export interface TopRowRoom {
  /** Where the island may start: after the menu button and a gap. */
  readonly left: number;
  /** Where it must end: before the toolbar and a gap, or before the right-hand controls. */
  readonly right: number;
}

const GAP = 8;

/** Measures the room now, or returns null while the canvas is not on screen. */
export function measureTopRow(container: ParentNode = document): TopRowRoom | null {
  const menu = container.querySelector(".main-menu-trigger")?.getBoundingClientRect();
  const layer = container.querySelector(".layer-ui__wrapper")?.getBoundingClientRect();
  if (!menu || !layer) return null;
  const toolbar = container.querySelector(".App-toolbar")?.getBoundingClientRect();
  const right = toolbar && toolbar.width > 0 ? toolbar.left : layer.left + layer.width / 2;
  return { left: Math.round(menu.right + GAP), right: Math.floor(right - GAP) };
}

/**
 * Calls `onChange` with the room now and whenever the canvas's layer changes size (the window,
 * a docked sidebar). Returns a function that stops watching.
 */
export function watchTopRow(onChange: (room: TopRowRoom) => void): () => void {
  let last = "";
  const measure = () => {
    const room = measureTopRow();
    if (!room) return;
    const key = `${room.left},${room.right}`;
    if (key === last) return;
    last = key;
    onChange(room);
  };
  const layer = document.querySelector(".layer-ui__wrapper");
  const observer = new ResizeObserver(measure);
  if (layer) observer.observe(layer);
  window.addEventListener("resize", measure);
  measure();
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", measure);
  };
}

/** Gives Excalidraw's menu button the name assistive technology reads for it (UI-8). */
export function nameMenuButton(container: ParentNode = document): void {
  const button = container.querySelector(".main-menu-trigger");
  if (button && button.getAttribute("aria-label") !== "Main menu") {
    button.setAttribute("aria-label", "Main menu");
  }
}

/**
 * Puts the keyboard on the main menu's button. Excalidraw removes the menu, and the item that
 * had the keyboard, once an item is chosen; a dialog that item opens then gives the keyboard
 * back to the button that opened the menu (D-053).
 */
export function focusMenuButton(container: ParentNode = document): void {
  const button = container.querySelector(".main-menu-trigger");
  if (button instanceof HTMLElement) button.focus({ preventScroll: true });
}
