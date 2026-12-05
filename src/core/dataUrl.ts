/**
 * Decoding a data URL into the bytes it carries. Excalidraw holds images as data URLs, on the
 * canvas and in `.excalidraw` files; Triya Board stores the bytes (ARCHITECTURE §5.2).
 *
 * `fetch(dataUrl)` is not used: the Content Security Policy only lets the page connect to its own
 * origin, and that is not relaxed for convenience.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  if (!dataUrl.startsWith("data:") || comma < 0) {
    throw new Error("Not a data URL");
  }
  const header = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  const mimeType = header.split(";")[0] || "application/octet-stream";

  if (!/;base64$/i.test(header)) {
    // Percent-encoded text, as used for small SVGs.
    return new Blob([decodeURIComponent(payload)], { type: mimeType });
  }
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}
