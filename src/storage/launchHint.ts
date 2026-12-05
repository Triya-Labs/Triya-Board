/**
 * A hint, kept outside the database, that this device has opened the app before.
 *
 * It exists only for speed (PERF-1): it can be read at once, before the database is open, so a
 * first launch can show the blank canvas straight away (HOME-3) instead of waiting to find out
 * that there is nothing to list. The database's `firstRunDone` setting stays the truth; a wrong
 * hint costs one redirect and never a board.
 */
const KEY = "triya:launched";

let launched: boolean | undefined;

/** True when the app has been opened on this device before, as far as the hint knows. */
export function hasLaunchedBefore(): boolean {
  if (launched === undefined) {
    try {
      launched = window.localStorage.getItem(KEY) !== null;
    } catch {
      // No local storage (blocked by a browser setting): every start then checks the database.
      launched = true;
    }
  }
  return launched;
}

/** Records that the app has been opened. Called once the first board exists or boards are listed. */
export function rememberLaunch(): void {
  if (launched === true) return;
  launched = true;
  try {
    window.localStorage.setItem(KEY, "1");
  } catch {
    // The hint is remembered for this session only.
  }
}
