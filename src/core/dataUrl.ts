/**
 * Decoding a data URL into the bytes it carries. Excalidraw holds images as data URLs, on the
 * canvas and in `.excalidraw` files; Triya Board stores the bytes (ARCHITECTURE §5.2).
 *
 * `fetch(dataUrl)` is not used: the Content Security Policy only lets the page connect to its own
 * origin, and that is not relaxed for convenience.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const { bytes, mimeType } = dataUrlToBytes(dataUrl);
  return new Blob([bytes], { type: mimeType });
}

/** The bytes a data URL carries, and their type. Throws for anything that is not a data URL. */
export function dataUrlToBytes(dataUrl: string): {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: string;
} {
  const comma = dataUrl.indexOf(",");
  if (!dataUrl.startsWith("data:") || comma < 0) {
    throw new Error("Not a data URL");
  }
  const header = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  const mimeType = header.split(";")[0] || "application/octet-stream";

  if (!/;base64$/i.test(header)) {
    // Percent-encoded text, as used for small SVGs.
    return { bytes: new TextEncoder().encode(decodeURIComponent(payload)), mimeType };
  }
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, mimeType };
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_CODES = Uint8Array.from(BASE64, (character) => character.charCodeAt(0));
const PAD = "=".charCodeAt(0);

/** Bytes as base64 text. Written out by hand: `btoa` needs a string of the whole image first. */
export function bytesToBase64(bytes: Uint8Array): string {
  const out = new Uint8Array(Math.ceil(bytes.length / 3) * 4);
  let at = 0;
  let index = 0;
  for (; index + 2 < bytes.length; index += 3) {
    const triple =
      ((bytes[index] ?? 0) << 16) | ((bytes[index + 1] ?? 0) << 8) | (bytes[index + 2] ?? 0);
    out[at++] = BASE64_CODES[triple >>> 18] ?? PAD;
    out[at++] = BASE64_CODES[(triple >>> 12) & 63] ?? PAD;
    out[at++] = BASE64_CODES[(triple >>> 6) & 63] ?? PAD;
    out[at++] = BASE64_CODES[triple & 63] ?? PAD;
  }
  const rest = bytes.length - index;
  if (rest > 0) {
    const triple = ((bytes[index] ?? 0) << 16) | (rest === 2 ? (bytes[index + 1] ?? 0) << 8 : 0);
    out[at++] = BASE64_CODES[triple >>> 18] ?? PAD;
    out[at++] = BASE64_CODES[(triple >>> 12) & 63] ?? PAD;
    out[at++] = rest === 2 ? (BASE64_CODES[(triple >>> 6) & 63] ?? PAD) : PAD;
    out[at++] = PAD;
  }
  return new TextDecoder("latin1").decode(out);
}

/**
 * Bytes as a base64 data URL, the form a standard `.excalidraw` file holds its images in
 * (EXP-1, EXP-4).
 */
export function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  return `data:${mimeType};base64,${bytesToBase64(bytes)}`;
}
