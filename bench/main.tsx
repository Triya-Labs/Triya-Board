/**
 * The bench page: plain Excalidraw from the same pinned package, with nothing of Triya Board
 * around it. It is the baseline for the start-up comparison (PERF-1) and, in later phases, the
 * "plain Excalidraw" that exported boards must open in (EXP-4). It is never deployed.
 *
 * This is the one deliberate exception to "only src/excalidraw imports the Excalidraw runtime".
 */
import "@excalidraw/excalidraw/index.css";
import { Excalidraw } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BENCH_SCENE_KEY } from "./sceneKey";

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
    /** Set by the end-to-end tests before the page loads (tests/e2e/fixtures.ts). */
    __TRIYA_E2E__?: boolean;
    /** The bench's Excalidraw, for the tests to look at what it shows. Only under the tests. */
    __benchApi?: ExcalidrawImperativeAPI;
  }
}

/**
 * Under the tests only: the drawing a test left in this origin's local storage, in the plain
 * `.excalidraw` file format. Without the tests' mark the bench is bare Excalidraw and reads nothing.
 */
function sceneFromTest(): { elements: never[]; appState?: object } | undefined {
  if (!window.__TRIYA_E2E__) return undefined;
  const stored = window.localStorage.getItem(BENCH_SCENE_KEY);
  if (!stored) return undefined;
  const file = JSON.parse(stored) as { elements: never[]; appState?: object };
  return { elements: file.elements, appState: file.appState };
}

const exposeToTests = window.__TRIYA_E2E__
  ? (api: ExcalidrawImperativeAPI) => {
      window.__benchApi = api;
    }
  : undefined;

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
      <Excalidraw initialData={sceneFromTest()} excalidrawAPI={exposeToTests} />
    </div>
  </StrictMode>,
);
