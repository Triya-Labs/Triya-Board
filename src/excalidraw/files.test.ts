import { describe, expect, it } from "vitest";
import {
  blobToDataUrl,
  canvasFileToStoredFile,
  dataUrlToBlob,
  storedFileToCanvasFile,
} from "./files";

const bytesOf = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];

describe("image conversion at the adapter boundary", () => {
  it("turns a base64 data URL into a Blob with the same bytes and type", async () => {
    const blob = dataUrlToBlob("data:image/png;base64,AAEC/w==");
    expect(blob.type).toBe("image/png");
    expect(await bytesOf(blob)).toEqual([0, 1, 2, 255]);
  });

  it("handles a percent-encoded data URL", async () => {
    const blob = dataUrlToBlob("data:image/svg+xml,%3Csvg%2F%3E");
    expect(blob.type).toBe("image/svg+xml");
    expect(await blob.text()).toBe("<svg/>");
  });

  it("rejects text that is not a data URL", () => {
    expect(() => dataUrlToBlob("https://example.com/a.png")).toThrow("Not a data URL");
  });

  it("round-trips bytes of every value, across the chunk boundary", async () => {
    const bytes = new Uint8Array(70_000).map((_, index) => index % 256);
    const dataUrl = await blobToDataUrl(new Blob([bytes]), "image/jpeg");
    expect(dataUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(await bytesOf(dataUrlToBlob(dataUrl))).toEqual([...bytes]);
  });

  it("converts between stored files and canvas files", async () => {
    const stored = canvasFileToStoredFile({
      id: "abc",
      dataURL: "data:image/png;base64,AAEC/w==",
      mimeType: "image/png",
      created: 1,
    });
    expect(stored.id).toBe("abc");
    expect(stored.mimeType).toBe("image/png");

    const back = await storedFileToCanvasFile(stored, 42);
    expect(back).toEqual({
      id: "abc",
      dataURL: "data:image/png;base64,AAEC/w==",
      mimeType: "image/png",
      created: 42,
      lastRetrieved: 42,
    });
  });
});
