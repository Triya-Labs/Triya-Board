/**
 * A colour of the canvas as a PDF takes it. Excalidraw keeps colours as CSS text; its own
 * palette and its colour field write hexadecimal ones, and "transparent".
 */
export interface PdfColour {
  /** Red, green and blue, each 0 to 1. */
  readonly rgb: readonly [number, number, number];
  /** 0 is clear, 1 is solid. */
  readonly alpha: number;
}

export function parseColour(css: string | undefined): PdfColour | undefined {
  const text = (css ?? "").trim().toLowerCase();
  if (text === "transparent") return { rgb: [0, 0, 0], alpha: 0 };
  if (text === "black") return { rgb: [0, 0, 0], alpha: 1 };
  if (text === "white") return { rgb: [1, 1, 1], alpha: 1 };
  const match = /^#([0-9a-f]{3,8})$/.exec(text);
  const digits = match?.[1];
  if (!digits || digits.length === 5 || digits.length === 7) return undefined;
  const wide = digits.length <= 4 ? [...digits].map((digit) => digit + digit).join("") : digits;
  const part = (at: number) => Number.parseInt(wide.slice(at, at + 2), 16) / 255;
  return {
    rgb: [part(0), part(2), part(4)],
    alpha: wide.length === 8 ? part(6) : 1,
  };
}
