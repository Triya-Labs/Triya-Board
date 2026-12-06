import type { SceneElement } from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
import { loadPdfEngine, loadPdfReader } from "@/pdf";
import type {} from "@/pdf/testHook";

/**
 * Lets the tests make a PDF of the open board and see it as pdf.js draws it, with the engine
 * and the canvas wired exactly as the app wires them. It does nothing unless a test has set the
 * flag before the app loaded.
 */
export function exposePdfToTests(canvas: CanvasApi): void {
  if (window.__TRIYA_E2E__ !== true) return;
  window.__triyaPdf = {
    async build({ identity, draft }) {
      const engine = await loadPdfEngine();
      return engine.buildPdf({
        elements: canvas.getElements() as readonly SceneElement[],
        identity,
        draft,
        tools: canvas.printTools(),
      });
    },
    async drawPage(bytes, pageNumber, width) {
      const reader = await loadPdfReader();
      const pdf = await reader.openPdf(bytes);
      try {
        const target = document.createElement("canvas");
        await pdf.renderPage(pageNumber, target, width);
        return target.toDataURL("image/png");
      } finally {
        await pdf.close();
      }
    },
  };
}
