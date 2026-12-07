import { useEffect, useRef } from "react";
import { CROSSING_DIM_OPACITY } from "@/core/limits";
import type { CanvasApi } from "@/excalidraw";
import { CANVAS_LAYER_CLASS } from "@/excalidraw";
import type { DimModel, SheetsController } from "./controller";

export interface SheetOverlayProps {
  readonly controller: SheetsController;
  readonly canvas: CanvasApi;
}

const NOTHING: DimModel = { sheets: [], crossing: [] };

interface View {
  readonly scrollX: number;
  readonly scrollY: number;
  readonly zoom: number;
  /** The colour of the canvas, which the dimming fades towards. */
  readonly background: string;
}

/**
 * Paints the overlay: a wash of the canvas colour over the box of every crossing element, with
 * the sheets cut out of it again. What is left is the part of each crossing element that lies
 * outside every sheet, which is the part that will not print (SHT-6).
 */
function paint(target: HTMLCanvasElement, dim: DimModel, view: View): void {
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(target.clientWidth * ratio);
  const height = Math.round(target.clientHeight * ratio);
  // Changing the size also clears the canvas, and gives it a new backing store: only when needed.
  if (target.width !== width || target.height !== height) {
    target.width = width;
    target.height = height;
  }
  const context = target.getContext("2d");
  if (!context) return;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
  if (dim.crossing.length === 0) return;

  // Scene units to canvas pixels, as Excalidraw maps them: (scene + scroll) × zoom.
  const scale = ratio * view.zoom;
  context.setTransform(scale, 0, 0, scale, view.scrollX * scale, view.scrollY * scale);
  context.beginPath();
  for (const quad of dim.crossing) {
    quad.forEach(([x, y], index) => {
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.closePath();
  }
  // One fill for all of them, so that where two crossing elements overlap the wash is not
  // laid on twice.
  context.globalAlpha = CROSSING_DIM_OPACITY;
  context.fillStyle = view.background;
  context.fill("nonzero");
  context.globalAlpha = 1;
  for (const sheet of dim.sheets) {
    context.clearRect(sheet.x, sheet.y, sheet.width, sheet.height);
  }
}

/**
 * The sheet overlay (ARCHITECTURE §6.2): a canvas above the drawing that dims what crosses out
 * of a sheet. It never takes pointer events, and it redraws only when the view is scrolled or
 * zoomed or the sheet facts change, at most once per frame.
 *
 * Give it to `<BoardCanvas canvasLayer>`.
 */
export function SheetOverlay({ controller, canvas }: SheetOverlayProps) {
  const element = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const target = element.current;
    if (!target) return;
    let frame = 0;
    /** Whether anything is painted on the overlay right now. */
    let painted = false;
    /** Whether a stroke is being drawn, or the view panned, right now. */
    let stroking = false;
    const draw = () => {
      frame = 0;
      if (stroking) return;
      const { dim, moving } = controller.getState();
      const shown = moving ? NOTHING : dim;
      // The common case: no element crosses a sheet's edge, and the overlay is already clear.
      // Scrolling such a board costs nothing here.
      if (shown.crossing.length === 0 && !painted) return;
      painted = shown.crossing.length > 0;
      const appState = canvas.getAppState();
      const colour = appState.viewBackgroundColor;
      paint(target, shown, {
        scrollX: appState.scrollX,
        scrollY: appState.scrollY,
        zoom: appState.zoom.value,
        background: !colour || colour === "transparent" ? "#ffffff" : colour,
      });
      // A clear overlay is not shown at all: the browser then has one canvas less to put on the
      // screen with every frame while drawing.
      target.style.visibility = painted ? "visible" : "hidden";
      // For the end-to-end tests: how many elements are dimmed right now.
      target.dataset.dimmed = String(shown.crossing.length);
    };
    const request = () => {
      if (frame === 0) frame = requestAnimationFrame(draw);
    };
    // While a stroke is drawn or the view is panned, the overlay steps aside, as it does while
    // something is dragged: one layer less for the browser with every frame (PERF-1), and the
    // dimming is back the moment the pointer is lifted. Selecting and dragging are left to the
    // controller's "moving".
    const strokeStarts = ({ tool }: { readonly tool: string }) => {
      if (tool === "selection" || tool === "lasso" || stroking) return;
      stroking = true;
      target.style.display = "none";
    };
    const strokeEnds = () => {
      if (!stroking) return;
      stroking = false;
      target.style.display = "";
      request();
    };
    const stops = [
      controller.subscribe(request),
      canvas.onScrollChange(request),
      canvas.onPointerDown(strokeStarts),
      canvas.onPointerUp(strokeEnds),
    ];
    // A cancelled pointer (a second finger starts a pinch) never reaches Excalidraw's pointer-up.
    window.addEventListener("pointerup", strokeEnds, true);
    window.addEventListener("pointercancel", strokeEnds, true);
    const resized = new ResizeObserver(request);
    resized.observe(target);
    request();
    return () => {
      for (const stop of stops) stop();
      window.removeEventListener("pointerup", strokeEnds, true);
      window.removeEventListener("pointercancel", strokeEnds, true);
      resized.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [controller, canvas]);

  return (
    <canvas
      ref={element}
      className={CANVAS_LAYER_CLASS}
      data-testid="sheet-overlay"
      data-dimmed="0"
      style={{ visibility: "hidden" }}
    />
  );
}
