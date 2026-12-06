import { svg2pdf } from "svg2pdf.js";
import type { DrawSvg } from "./vectorEmitter";

/**
 * Draws an SVG onto a PDF page with svg2pdf.js. A file of its own because svg2pdf.js needs a
 * browser to be loaded at all: the engine's unit tests run without one and stand in for it.
 *
 * svg2pdf.js is called as a function, not as the `doc.svg()` it adds to jsPDF: a document only
 * has the methods that were known when it was made, and this file is fetched after that.
 */
export const drawSvgWithSvg2Pdf: DrawSvg = async (doc, svg, page) => {
  await svg2pdf(svg, doc, { x: 0, y: 0, width: page.width, height: page.height });
};
