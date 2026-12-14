/**
 * Where the keyboard goes in a dialog, a menu or a popover (UI-14, REDESIGN.md §5.4). Pure
 * helpers over the DOM, so the rules can be tested without a browser.
 */

/** Everything that can take the keyboard by Tab. */
export const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

/** The controls inside `root` that Tab visits, in document order. */
export function focusables(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) =>
      !element.closest("[inert], [hidden]") && element.getAttribute("aria-hidden") !== "true",
  );
}

/**
 * The control a dialog gives the keyboard to when it opens: the one marked `data-autofocus`,
 * otherwise its primary (submit) button, otherwise its first control other than the close
 * button, and when every control is disabled, its heading. Never nothing: Escape must reach
 * the dialog (audit B's Move dialog).
 */
export function initialFocusTarget(
  root: ParentNode,
  options: { readonly heading: HTMLElement | null; readonly skip?: HTMLElement | null },
): HTMLElement | null {
  const marked = root.querySelector<HTMLElement>("[data-autofocus]");
  if (marked && !isDisabled(marked)) return marked;
  const submit = root.querySelector<HTMLElement>("button[type=submit]");
  if (submit && !isDisabled(submit)) return submit;
  const first = focusables(root).find((element) => element !== options.skip);
  return first ?? options.heading;
}

function isDisabled(element: HTMLElement): boolean {
  return (
    (element as HTMLButtonElement).disabled === true ||
    element.closest("fieldset:disabled") !== null
  );
}

/**
 * Where Tab (or Shift+Tab) goes next inside a trap: around the ends instead of out of it.
 * Returns null when the browser's own move stays inside.
 */
export function wrapTarget(
  list: readonly HTMLElement[],
  current: Element | null,
  backwards: boolean,
): HTMLElement | null {
  if (list.length === 0) return null;
  const first = list[0] ?? null;
  const last = list[list.length - 1] ?? null;
  const index = current ? list.indexOf(current as HTMLElement) : -1;
  if (index === -1) return backwards ? last : first;
  if (backwards && index === 0) return last;
  if (!backwards && index === list.length - 1) return first;
  return null;
}
