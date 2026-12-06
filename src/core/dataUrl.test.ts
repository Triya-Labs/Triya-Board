import { describe, expect, it } from "vitest";
import { bytesToBase64, bytesToDataUrl, dataUrlToBytes } from "./dataUrl";

describe("data URLs (EXP-1, EXP-4)", () => {
  it("writes base64 exactly as the platform does, for every length of the last group", () => {
    for (const length of [0, 1, 2, 3, 4, 5, 1000, 65_537]) {
      const bytes = Uint8Array.from({ length }, (_, index) => (index * 37 + 11) & 255);
      expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
    }
  });

  it("reads back what it writes", () => {
    const bytes = Uint8Array.from([0, 255, 1, 128, 64, 7]);
    const url = bytesToDataUrl(bytes, "image/png");
    expect(url.startsWith("data:image/png;base64,")).toBe(true);
    expect(dataUrlToBytes(url)).toEqual({ bytes, mimeType: "image/png" });
  });
});
