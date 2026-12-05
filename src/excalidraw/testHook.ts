import type { CanvasApi } from "./canvasApi";

declare global {
  interface Window {
    /** Set by the end-to-end tests before the app loads. Never set in normal use. */
    __TRIYA_E2E__?: boolean;
    /** The canvas, exposed to the end-to-end tests only when `__TRIYA_E2E__` is set. */
    __triyaCanvas?: CanvasApi;
  }
}

/**
 * Lets the end-to-end tests read the canvas (for example to count elements after drawing).
 * It does nothing unless a test has set the flag before the app loaded.
 */
export function exposeCanvasToTests(canvas: CanvasApi): void {
  if (window.__TRIYA_E2E__ === true) {
    window.__triyaCanvas = canvas;
  }
}

/** Takes the canvas away from the tests again once it has left the screen. */
export function hideCanvasFromTests(canvas: CanvasApi | undefined): void {
  if (canvas !== undefined && window.__triyaCanvas === canvas) {
    window.__triyaCanvas = undefined;
  }
}
