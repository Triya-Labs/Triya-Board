/**
 * The entry script. It is deliberately tiny and imports neither React nor Excalidraw: its job is
 * to start downloading the app shell, the canvas and the storage layer at the same moment, instead of one after
 * the other, so the editor starts as fast as plain Excalidraw does (PERF-1, DECISIONS D-016).
 */
import "@/ui/tokens.css";
import { loadHome } from "@/app/screenLoaders";
import { isPhoneViewport } from "@/core/viewport";
// The loader is imported directly, not through the adapter's index, to keep React out of here.
import { preloadBoardCanvas } from "@/excalidraw/loader";
import { hasLaunchedBefore, openStorage } from "@/storage";
import { listenForInstallOffer } from "@/ui/install";

// Chrome and Edge make their offer to install the app early, and only once per page load.
listenForInstallOffer();

// Every screen either shows the canvas or leads to it, so its download starts now, next to the
// app shell. Phones only get a notice and download nothing more (PRD §2).
if (!isPhoneViewport({ width: window.innerWidth, height: window.innerHeight })) {
  preloadBoardCanvas().catch(() => {
    // <BoardCanvas> reports the failure and offers a reload.
  });
  // A device that has been here before has boards to show, so storage is opened at the same
  // moment. On a first launch there is nothing to read: the editor opens storage once the blank
  // canvas is up, instead of making the canvas share the processor with it.
  if (hasLaunchedBefore()) {
    openStorage().catch(() => {
      // The screen that needs storage reports the failure.
    });
    // The home screen is a download of its own. A start that is not on a board will show it, so
    // it is asked for now too, next to everything else.
    if (!window.location.pathname.startsWith("/b/")) {
      loadHome().catch(() => {
        // The app shell reports the failure and offers a reload.
      });
    }
  }
}

void import("@/app/start");
