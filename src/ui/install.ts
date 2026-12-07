/**
 * The browser's offer to install the app (Chrome and Edge; ARCHITECTURE §11). The browser makes
 * the offer once per page load, often before any screen is ready, so the entry script starts
 * listening at once and keeps it here until the About panel or the home screen offers it.
 *
 * Safari has no such offer: on an iPad the app is installed with "Add to Home Screen", which
 * those screens explain instead.
 */

/** The part of Chrome's `BeforeInstallPromptEvent` that the app uses. */
export interface InstallOffer extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: "accepted" | "dismissed" }>;
}

/** Sent on `window` when an offer arrives or is used up. */
export const INSTALL_OFFER_EVENT = "triya:install-offer";

let offer: InstallOffer | null = null;

/** Called by the entry script. Keeps the offer instead of letting the browser show its banner. */
export function listenForInstallOffer(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    offer = event as InstallOffer;
    window.dispatchEvent(new Event(INSTALL_OFFER_EVENT));
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    window.dispatchEvent(new Event(INSTALL_OFFER_EVENT));
  });
}

/** The offer the browser has made, if it has made one that was not used yet. */
export function installOffer(): InstallOffer | null {
  return offer;
}

/** Shows the browser's own install dialog. An offer can be used once. */
export async function install(): Promise<boolean> {
  const current = offer;
  if (!current) return false;
  offer = null;
  window.dispatchEvent(new Event(INSTALL_OFFER_EVENT));
  await current.prompt();
  const choice = await current.userChoice;
  return choice.outcome === "accepted";
}
