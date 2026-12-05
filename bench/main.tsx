/**
 * The bench page: plain Excalidraw from the same pinned package, with nothing of Triya Board
 * around it. It is the baseline for the start-up comparison (PERF-1) and, in later phases, the
 * "plain Excalidraw" that exported boards must open in (EXP-4). It is never deployed.
 *
 * This is the one deliberate exception to "only src/excalidraw imports the Excalidraw runtime".
 */
import "@excalidraw/excalidraw/index.css";
import { Excalidraw } from "@excalidraw/excalidraw";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

// Fonts come from the bench's own origin, as in the app, so the comparison is like for like and
// the bench works offline.
window.EXCALIDRAW_ASSET_PATH = new URL("/excalidraw-assets/", window.location.origin).toString();

const root = document.getElementById("root");
if (!root) {
  throw new Error("#root is missing");
}

createRoot(root).render(
  <StrictMode>
    <div style={{ position: "fixed", inset: 0 }}>
      <Excalidraw />
    </div>
  </StrictMode>,
);
