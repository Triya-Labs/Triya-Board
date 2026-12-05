/**
 * The entry script. It is deliberately tiny and imports neither React nor Excalidraw: its job is
 * to start downloading the app shell and the canvas at the same moment, instead of one after
 * the other, so the editor starts as fast as plain Excalidraw does (PERF-1, DECISIONS D-016).
 */
import "@/ui/tokens.css";
import { isPhoneViewport } from "@/core/viewport";
// The loader is imported directly, not through the adapter's index, to keep React out of here.
import { preloadBoardCanvas } from "@/excalidraw/loader";

// Every route shows the canvas for now. Phones only get a notice and never download it (PRD §2).
if (!isPhoneViewport({ width: window.innerWidth, height: window.innerHeight })) {
  preloadBoardCanvas().catch(() => {
    // <BoardCanvas> reports the failure and offers a reload.
  });
}

void import("@/app/start");
