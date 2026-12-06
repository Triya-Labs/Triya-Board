/**
 * Stands in for the helpers jsPDF would fetch to turn HTML or SVG into PDF (html2canvas,
 * dompurify, canvg). Triya Board never uses those functions, so the build points their imports
 * here (vite.config.ts) and ships none of them.
 */
export default undefined;
