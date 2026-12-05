import { describe, expect, it } from "vitest";
import { readSheetMeta, readTriyaMeta, withTriyaMeta } from "./triyaMeta";

const sheet = { v: 1, kind: "sheet", size: "A3", orientation: "landscape", order: 1 };
const frame = (triya: unknown) => ({ type: "frame", customData: { triya } });

describe("readTriyaMeta", () => {
  it("reads a sheet", () => {
    expect(readTriyaMeta(frame(sheet))).toEqual(sheet);
  });

  it("reads the kinds later phases use", () => {
    const background = { v: 1, kind: "sheetBackground", sheetId: "s" };
    const strip = { v: 1, kind: "titleStrip", sheetId: "s", part: "field:revision" };
    const balloon = { v: 1, kind: "balloon", n: 3 };
    expect(readTriyaMeta({ type: "image", customData: { triya: background } })).toEqual(background);
    expect(readTriyaMeta({ type: "text", customData: { triya: strip } })).toEqual(strip);
    expect(readTriyaMeta({ type: "ellipse", customData: { triya: balloon } })).toEqual(balloon);
  });

  it("treats an element without metadata as ordinary", () => {
    expect(readTriyaMeta({ type: "rectangle" })).toBeUndefined();
    expect(readTriyaMeta({ type: "rectangle", customData: {} })).toBeUndefined();
    expect(readTriyaMeta({ type: "rectangle", customData: { other: 1 } })).toBeUndefined();
  });

  it.each([
    ["a newer version", { ...sheet, v: 2 }],
    ["no version", { kind: "sheet", size: "A3", orientation: "landscape", order: 1 }],
    ["an unknown kind", { v: 1, kind: "hologram" }],
    ["an unknown paper size", { ...sheet, size: "B5" }],
    ["an unknown orientation", { ...sheet, orientation: "diagonal" }],
    ["an order that is not a number", { ...sheet, order: "1" }],
    ["an order that is not finite", { ...sheet, order: Number.NaN }],
    ["a damaged custom paper", { ...sheet, paper: { widthPt: 0, heightPt: 100 } }],
    ["an unknown source", { ...sheet, source: "scan" }],
    ["a strip part without its sheet", { v: 1, kind: "titleStrip", part: "frame" }],
    ["a background without its sheet", { v: 1, kind: "sheetBackground" }],
    ["something that is not a record", "sheet"],
    ["an array", [sheet]],
    ["null", null],
  ])("does not understand %s, and so leaves the element alone", (_name, triya) => {
    expect(readTriyaMeta(frame(triya))).toBeUndefined();
  });

  it("accepts the custom paper of a sheet made from a PDF page", () => {
    const pdfSheet = { ...sheet, paper: { widthPt: 612, heightPt: 792 }, source: "pdf" };
    expect(readTriyaMeta(frame(pdfSheet))).toEqual(pdfSheet);
  });
});

describe("readSheetMeta", () => {
  it("reads a frame that is a sheet", () => {
    expect(readSheetMeta(frame(sheet))).toEqual(sheet);
  });

  it("does not take a rectangle with sheet metadata for a sheet", () => {
    expect(readSheetMeta({ type: "rectangle", customData: { triya: sheet } })).toBeUndefined();
  });

  it("does not take another kind on a frame for a sheet", () => {
    expect(readSheetMeta(frame({ v: 1, kind: "balloon" }))).toBeUndefined();
  });
});

describe("withTriyaMeta", () => {
  it("keeps what else the element carries in customData", () => {
    const meta = { v: 1, kind: "sheet", size: "A4", orientation: "portrait", order: 2 } as const;
    expect(withTriyaMeta({ plugin: "x", triya: sheet }, meta)).toEqual({
      plugin: "x",
      triya: meta,
    });
    expect(withTriyaMeta(undefined, meta)).toEqual({ triya: meta });
  });
});
