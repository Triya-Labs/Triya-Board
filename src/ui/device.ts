/**
 * What kind of device and window the app runs in, for the few places that behave differently
 * on an iPad (STO-3).
 */

/** An iPad, including one whose Safari asks for desktop sites and calls itself a Mac. */
export function isIpad(): boolean {
  const agent = navigator.userAgent;
  return /iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
}

/** The app was opened from the home screen or the dock, not in a browser tab. */
export function isInstalled(): boolean {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standalone || window.matchMedia("(display-mode: standalone)").matches;
}
