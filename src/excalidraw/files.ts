import type { StoredFile } from "@/core/model";

/**
 * Conversion between how Excalidraw holds an image (a base64 data URL) and how Triya Board
 * stores one (a Blob). It happens here, at the adapter boundary, so that storage never holds
 * data URLs, which are a third larger than the bytes they carry (ARCHITECTURE §5.2).
 *
 * `fetch(dataUrl)` is not used: the Content Security Policy only lets the page connect to its own
 * origin, and that is not relaxed for convenience.
 */

const CHUNK = 0x8000;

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

export async function blobToDataUrl(blob: Blob, mimeType: string): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
  }
  return `data:${mimeType || blob.type || "application/octet-stream"};base64,${btoa(binary)}`;
}

/** The shape of one entry in Excalidraw's file table. */
export interface CanvasFile {
  readonly id: string;
  readonly dataURL: string;
  readonly mimeType: string;
  readonly created: number;
  readonly lastRetrieved?: number;
}

export async function storedFileToCanvasFile(file: StoredFile, now: number): Promise<CanvasFile> {
  return {
    id: file.id,
    dataURL: await blobToDataUrl(file.blob, file.mimeType),
    mimeType: file.mimeType,
    created: now,
    lastRetrieved: now,
  };
}

export function canvasFileToStoredFile(file: CanvasFile): StoredFile {
  return { id: file.id, blob: dataUrlToBlob(file.dataURL), mimeType: file.mimeType };
}
