import "svg2pdf.js";
import type { DrawSvg } from "./vectorEmitter";

/**
 * Draws an SVG onto a PDF page with svg2pdf.js. A file of its own because svg2pdf.js needs a
 * browser to be loaded at all: the engine's unit tests run without one and stand in for it.
 */
export const drawSvgWithSvg2Pdf: DrawSvg = async (doc, svg, page) => {
  await doc.svg(svg, { x: 0, y: 0, width: page.width, height: page.height });
};
