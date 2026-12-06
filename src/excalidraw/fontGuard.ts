import type { DeclaredFontFace } from "./fontSources";
import { keepOwnOriginSources } from "./fontSources";

let installed = false;

/**
 * Makes sure no font is ever declared with a source on another origin (PRV-1).
 *
 * Excalidraw 0.18.1 declares every font with two sources: the asset path we configure, and a
 * hard-coded CDN fallback (`https://esm.sh/@excalidraw/excalidraw@…`). The fallback cannot be
 * switched off from outside. The CSP stops it from ever being fetched, but the browser still
 * evaluates and reports it for each of the library's ~230 font faces on every start.
 *
 * This wraps the browser's `FontFace` constructor so that sources on other origins are removed
 * before a font face is created. It does not touch Excalidraw: it narrows a browser API for the
 * whole page, which is what the app wants anyway. See DECISIONS.md D-014.
 *
 * Must run before the library loads. Safe to call more than once.
 */
export function installFontOriginGuard(): void {
  if (installed || typeof window.FontFace !== "function") {
    return;
  }
  installed = true;

  const NativeFontFace = window.FontFace;
  const origin = window.location.origin;

  class OwnOriginFontFace extends NativeFontFace implements DeclaredFontFace {
    /** Where the font's file is. The browser does not say; the PDF engine reads the same file. */
    readonly ownSource: string | undefined;

    constructor(family: string, source: string | BufferSource, descriptors?: FontFaceDescriptors) {
      const kept = typeof source === "string" ? keepOwnOriginSources(source, origin) : source;
      super(family, kept, descriptors);
      this.ownSource = typeof kept === "string" ? kept : undefined;
    }
  }

  window.FontFace = OwnOriginFontFace;
}
