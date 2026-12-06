import { describe, expect, it } from "vitest";
import { dataUrlBytes, jpegProblem, pngProblem } from "./imageEmitter";
import { deepPng, tinyJpeg, tinyPng } from "./testSupport";

/** A JPEG's first bytes: its start, then a segment for each marker and body given. */
function jpegWith(...segments: [marker: number, body: number[]][]): Uint8Array {
  const bytes = [0xff, 0xd8];
  for (const [marker, body] of segments) {
    const length = body.length + 2;
    bytes.push(0xff, marker, length >> 8, length & 0xff, ...body);
  }
  return new Uint8Array([...bytes, 0xff, 0xd9]);
}

/** An Exif block that says which way up the picture is. */
function exifOrientation(value: number): number[] {
  return [
    ...[0x45, 0x78, 0x69, 0x66, 0, 0], // "Exif"
    ...[0x4d, 0x4d, 0, 42, 0, 0, 0, 8], // big-endian TIFF, first directory at 8
    ...[0, 1], // one entry
    ...[0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0], // Orientation, short, 1 value
  ];
}

/** A frame header for a picture with this many colour components. */
const frameHeader = (components: number) => [8, 0, 6, 0, 8, components];

describe("pictures the PDF can hold as they are", () => {
  it("reads the bytes of a data URL", () => {
    expect(dataUrlBytes("data:image/png;base64,AQID")).toEqual(new Uint8Array([1, 2, 3]));
    expect(dataUrlBytes("data:text/plain,hello")).toBeUndefined();
    expect(dataUrlBytes("https://elsewhere.test/a.png")).toBeUndefined();
  });

  it("takes an ordinary JPEG and an ordinary PNG", () => {
    expect(jpegProblem(tinyJpeg())).toBeUndefined();
    expect(pngProblem(tinyPng())).toBeUndefined();
  });

  it("does not take a JPEG that is turned by its own data: a PDF would show it unturned", () => {
    const frame: [number, number[]] = [0xc0, frameHeader(3)];
    expect(jpegProblem(jpegWith([0xe1, exifOrientation(1)], frame))).toBeUndefined();
    expect(jpegProblem(jpegWith([0xe1, exifOrientation(6)], frame))).toBe(
      "the JPEG is turned by its own data",
    );
  });

  it("does not take a JPEG in four colours", () => {
    expect(jpegProblem(jpegWith([0xc0, frameHeader(3)]))).toBeUndefined();
    expect(jpegProblem(jpegWith([0xc0, frameHeader(1)]))).toBeUndefined();
    // Also a progressive one.
    expect(jpegProblem(jpegWith([0xc2, frameHeader(4)]))).toBe(
      "the JPEG is not grey or three-colour",
    );
  });

  it("does not take what is not a JPEG or a PNG at all", () => {
    expect(jpegProblem(tinyPng())).toBeDefined();
    expect(pngProblem(tinyJpeg())).toBe("the file is not a PNG");
  });

  it("does not take a PNG the PDF writer cannot read", () => {
    expect(pngProblem(deepPng())).toBe("the PNG has 16 bits a colour");
    const interlaced = tinyPng();
    interlaced[28] = 1;
    expect(pngProblem(interlaced)).toBe("the PNG is interlaced");
  });
});
