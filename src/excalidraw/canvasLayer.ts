/**
 * The class for an element given to `<BoardCanvas canvasLayer>`: it fills the canvas, sits above
 * the drawing and below the canvas's toolbars, takes no pointer events, and follows the canvas
 * into dark mode (styles in `canvas.css`). Kept apart from the canvas component so that using
 * the name does not load the Excalidraw runtime.
 */
export const CANVAS_LAYER_CLASS = "triya-canvas-layer";
