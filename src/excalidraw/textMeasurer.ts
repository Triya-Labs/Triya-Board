/**
 * Measures text as Excalidraw lays it out, for elements the app writes itself (the title strip,
 * ARCHITECTURE §6.3). A text element must carry the width and height of its text in its font;
 * guessed numbers would put the text in the wrong place in the PDF.
 *
 * A measurement is only right once the font is there. Excalidraw's fonts are fetched in pieces,
 * by the characters that are used, so text is measurable when the pieces for *its* characters
 * have arrived. Until then `measure` answers undefined, starts the fetch, and tells its
 * listeners when it is worth asking again.
 */

/** The size of a piece of text. The same shape as `TextSize` in the smart layer. */
export interface MeasuredText {
  readonly width: number;
  readonly height: number;
  /** Line height as a multiple of the font size. */
  readonly lineHeight: number;
}

export interface TextMeasurer {
  /** The size of `text` at this font size, or undefined while its font is being fetched. */
  measure(text: string, fontSize: number): MeasuredText | undefined;
  /** Calls `listener` when text that could not be measured can be. Returns a stop function. */
  onReady(listener: () => void): () => void;
}

/** The two things of the browser's font set this uses. */
export interface FontSet {
  check(font: string, text?: string): boolean;
  load(font: string, text?: string): Promise<unknown>;
}

export interface TextMeasurerOptions {
  /** The font's name as the browser knows it, such as "Nunito". */
  readonly fontName: string;
  /** Lays the text out in that font, as Excalidraw does for a text element. */
  readonly layOut: (text: string, fontSize: number) => MeasuredText;
  readonly fonts: FontSet;
}

/** Remembered measurements and checked texts are dropped when there are this many. */
const MAX_REMEMBERED = 4_000;

export function createTextMeasurer(options: TextMeasurerOptions): TextMeasurer {
  const { fontName, layOut, fonts } = options;
  // Which pieces of the font a text needs does not depend on the size.
  const font = `16px "${fontName}"`;
  const listeners = new Set<() => void>();
  const sizes = new Map<string, MeasuredText>();
  const ready = new Set<string>();
  const fetching = new Set<string>();

  const isReady = (text: string): boolean => {
    if (ready.has(text)) return true;
    if (fetching.has(text)) return false;
    let loaded: boolean;
    try {
      loaded = fonts.check(font, text);
    } catch {
      // A browser that cannot say is taken at its word that the text can be drawn.
      loaded = true;
    }
    if (loaded) {
      if (ready.size >= MAX_REMEMBERED) ready.clear();
      ready.add(text);
      return true;
    }
    fetching.add(text);
    const done = () => {
      fetching.delete(text);
      // Also after a failed fetch: the text is then drawn in a fallback font, and measured so.
      ready.add(text);
      // Sizes taken while a piece of the font was missing are not to be trusted.
      sizes.clear();
      for (const listener of [...listeners]) listener();
    };
    fonts.load(font, text).then(done, done);
    return false;
  };

  return {
    measure(text, fontSize) {
      if (!isReady(text)) return undefined;
      const key = `${fontSize}\n${text}`;
      const known = sizes.get(key);
      if (known) return known;
      const size = layOut(text, fontSize);
      if (sizes.size >= MAX_REMEMBERED) sizes.clear();
      sizes.set(key, size);
      return size;
    },
    onReady(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
