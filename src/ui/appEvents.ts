/** Sent on `window` when boards were added outside the home screen's own actions. */
export const BOARDS_CHANGED_EVENT = "triya:boards-changed";

/** Sent on `window` to show the About panel, from wherever it is asked for. */
export const OPEN_ABOUT_EVENT = "triya:open-about";

export function openAbout(): void {
  window.dispatchEvent(new Event(OPEN_ABOUT_EVENT));
}
