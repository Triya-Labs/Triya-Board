/**
 * The toolbar's "More tools" menu, the shapes button at the toolbar's right end (IN-1, D-115).
 * Triya Board puts its own entries at the top of it: Insert PDF pages, where people look for a
 * way to bring something onto the board.
 *
 * Excalidraw 0.18.1 has no prop for this menu. It renders the menu itself, and only while it is
 * open, so the menu is found from outside by its stable class names, as lockdown.css and
 * topRow.ts find their parts. Nothing in the library is changed. The watch costs nothing while
 * drawing: it is set up by a click on the menu's button, and it then hears only the toolbar row
 * gaining or losing a child, which happens as the menu opens and closes.
 */
import type { CanvasMenuItem } from "./BoardCanvas";

/** Excalidraw's button that opens and closes the menu. */
const TRIGGER = ".App-toolbar__extra-tools-trigger";
/** The menu's list, while it is open. */
const LIST = ".App-toolbar__extra-tools-dropdown .dropdown-menu-container";

/** The canvas menu's entries that are also offered at the top of More tools, in order. */
export function moreToolsItems(items: readonly CanvasMenuItem[] | undefined): CanvasMenuItem[] {
  return items?.filter((item) => item.moreTools === true) ?? [];
}

/**
 * Calls `onList` with the menu's list as the menu opens, and with null as it closes. Returns a
 * function that stops watching.
 */
export function watchMoreTools(
  root: HTMLElement,
  onList: (list: HTMLElement | null) => void,
): () => void {
  let row: Node | null = null;
  let list: HTMLElement | null = null;
  const look = () => {
    const found = root.querySelector<HTMLElement>(LIST);
    if (found === list) return;
    list = found;
    onList(found);
  };
  const observer = new MutationObserver(look);
  // Heard before Excalidraw handles the click: the row is watched by the time the menu is added
  // to it. The toolbar is made again after view mode, so the row is looked up on every click.
  const onClick = (event: MouseEvent) => {
    const trigger = event.target instanceof Element ? event.target.closest(TRIGGER) : null;
    const parent = trigger?.parentNode ?? null;
    if (parent === null || parent === row) return;
    observer.disconnect();
    row = parent;
    observer.observe(parent, { childList: true });
  };
  root.addEventListener("click", onClick, { capture: true });
  look();
  return () => {
    root.removeEventListener("click", onClick, { capture: true });
    observer.disconnect();
  };
}

/**
 * Closes the menu the way its own button does, and leaves the keyboard on that button: a dialog
 * that an entry opens gives the keyboard back to it (D-053).
 */
export function closeMoreTools(root: HTMLElement): void {
  const trigger = root.querySelector<HTMLElement>(TRIGGER);
  if (!trigger || root.querySelector(LIST) === null) return;
  trigger.focus({ preventScroll: true });
  trigger.click();
}
