import type { Font } from "fontkit/core";
import { create, registerFormat } from "fontkit/core";
import { TTFFont } from "fontkit/formats/TTFFont";
import { WOFF2Font } from "fontkit/formats/WOFF2Font";

/**
 * Opens a font file with fontkit: the engine that shapes text (which glyphs, where) and cuts a
 * font down to the glyphs a PDF uses. Only the two formats the app meets are taken in, and only
 * fontkit's general shaper: the scripts the bundled fonts cover need no other.
 */
registerFormat(WOFF2Font);
registerFormat(TTFFont);

export type { Font, Glyph, GlyphRun } from "fontkit/core";

export function openFont(bytes: Uint8Array): Font {
  return create(bytes);
}
