import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import type { DocumentIdentity } from "@/core/fileName";
import type { SceneElement } from "@/core/sheets";
import { buildPdf, pdfProperties } from "./document";
import { recordingRasteriser, shape, sheet } from "./testSupport";
import { NoSheetsError } from "./types";

const IDENTITY: DocumentIdentity = { number: "SK-001", revision: "B", title: "Inlet manifold" };

/** Reads a generated PDF back with pdf.js: its pages, its properties and its text. */
async function read(bytes: ArrayBuffer) {
  const task = getDocument({ data: new Uint8Array(bytes.slice(0)), useSystemFonts: false });
  const document = await task.promise;
  const pages: { width: number; height: number; text: string; images: number }[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const page = await document.getPage(number);
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
    const content = await page.getTextContent();
    const text = content.items.map((item) => ("str" in item ? item.str : "")).join("");
    const operators = await page.getOperatorList();
    const images = operators.fnArray.filter((fn) => fn === OPS.paintImageXObject).length;
    pages.push({ width: x1 - x0, height: y1 - y0, text, images });
  }
  const { info } = await document.getMetadata();
  await task.destroy();
  return { pages, info: info as Record<string, unknown> };
}

async function build(elements: readonly SceneElement[], draft = false, identity = IDENTITY) {
  const { rasterise, requests } = recordingRasteriser();
  const built = await buildPdf({ elements, identity, draft, rasterise });
  return { built, requests, read: await read(built.bytes) };
}

describe("PDF assembly (OUT-2)", () => {
  it("makes one page per sheet, in sheet order, each at its exact paper size in points", async () => {
    const elements = [
      // Drawn in another order than the sheet list has them.
      sheet("third", "Tabloid", "landscape", 3, { x: 5000 }),
      sheet("first", "A3", "landscape", 1),
      sheet("second", "A4", "portrait", 2, { x: 2000 }),
      sheet("fourth", "Letter", "portrait", 4, { x: 8000 }),
      sheet("fifth", "A2", "landscape", 5, { x: 11_000 }),
    ];
    const { built, read: pdf } = await build(elements);

    expect(built.pages.map((page) => page.sheetId)).toEqual([
      "first",
      "second",
      "third",
      "fourth",
      "fifth",
    ]);
    expect(built.pages.map((page) => page.number)).toEqual([1, 2, 3, 4, 5]);
    const mm = (value: number) => (value / 25.4) * 72;
    const expected = [
      [mm(420), mm(297)],
      [mm(210), mm(297)],
      [17 * 72, 11 * 72],
      [8.5 * 72, 11 * 72],
      [mm(594), mm(420)],
    ];
    expect(pdf.pages).toHaveLength(5);
    pdf.pages.forEach((page, index) => {
      expect(page.width).toBeCloseTo(expected[index]?.[0] ?? 0, 2);
      expect(page.height).toBeCloseTo(expected[index]?.[1] ?? 0, 2);
      expect(built.pages[index]?.widthPt).toBeCloseTo(page.width, 2);
      expect(built.pages[index]?.heightPt).toBeCloseTo(page.height, 2);
    });
  });

  it("prints a sheet that is larger than its paper on that paper (k ≠ 1)", async () => {
    const elements = [
      sheet("big", "A4", "landscape", 1, { scale: 2.5 }),
      shape("on-big", 100, 100),
      sheet("exact", "A4", "landscape", 2, { x: 9000 }),
      shape("on-exact", 9100, 100),
    ];
    const { read: pdf, requests } = await build(elements);
    for (const page of pdf.pages) {
      expect(page.width).toBeCloseTo((297 / 25.4) * 72, 2);
      expect(page.height).toBeCloseTo((210 / 25.4) * 72, 2);
    }
    // Both pictures have the pixels of an A4 page, whatever the frame's size on the canvas.
    expect(requests.map((request) => [request.width, request.height])).toEqual([
      [3507, 2480],
      [3507, 2480],
    ]);
    expect(requests[0]?.frame.width).toBeCloseTo(requests[1] ? requests[1].frame.width * 2.5 : 0);
  });

  it("puts on each page what prints on its sheet, in drawing order, and nothing else", async () => {
    const elements = [
      shape("under", 100, 100),
      sheet("one", "A4", "landscape", 1),
      shape("scratch", -900, -900),
      shape("over", 150, 150),
      shape("crossing", -20, 300),
      sheet("two", "A4", "landscape", 2, { x: 3000 }),
      shape("on-two", 3100, 100),
    ];
    const { requests, read: pdf } = await build(elements);
    expect(requests.map((request) => request.elements.map((element) => element.id))).toEqual([
      ["under", "over", "crossing"],
      ["on-two"],
    ]);
    expect(requests.map((request) => request.frame.id)).toEqual(["one", "two"]);
    expect(pdf.pages.map((page) => page.images)).toEqual([1, 1]);
  });

  it("leaves the page of an empty sheet blank", async () => {
    const { requests, read: pdf } = await build([sheet("empty", "A4", "portrait", 1)]);
    expect(requests).toEqual([]);
    expect(pdf.pages.map((page) => page.images)).toEqual([0]);
  });

  it("refuses a board without a sheet", async () => {
    const { rasterise } = recordingRasteriser();
    await expect(
      buildPdf({ elements: [shape("a", 0, 0)], identity: IDENTITY, draft: false, rasterise }),
    ).rejects.toBeInstanceOf(NoSheetsError);
  });

  it("reports its progress page by page", async () => {
    const { rasterise } = recordingRasteriser();
    const progress: string[] = [];
    await buildPdf({
      elements: [sheet("a", "A4", "portrait", 1), sheet("b", "A4", "portrait", 2, { x: 2000 })],
      identity: IDENTITY,
      draft: false,
      rasterise,
      onProgress: (done, total) => progress.push(`${done}/${total}`),
    });
    expect(progress).toEqual(["1/2", "2/2"]);
  });
});

describe("file name and properties (OUT-3)", () => {
  it("names the file from number, revision and title", async () => {
    const { built } = await build([sheet("a", "A4", "portrait", 1)]);
    expect(built.fileName).toBe("SK-001 Rev B Inlet manifold.pdf");
    expect(built.engine).toBe("raster-1");
  });

  it("writes title, number and revision into the PDF's properties", async () => {
    const { read: pdf } = await build([sheet("a", "A4", "portrait", 1)]);
    expect(pdf.info.Title).toBe("SK-001 Rev B Inlet manifold");
    expect(pdf.info.Subject).toBe("Document SK-001, Revision B");
    expect(pdf.info.Keywords).toBe("SK-001, Rev B");
    expect(pdf.info.Creator).toBe("Triya Board");
  });

  it("leaves a blank number out of both", async () => {
    const identity = { number: null, revision: "0", title: "Pump room" };
    const { built, read: pdf } = await build([sheet("a", "A4", "portrait", 1)], false, identity);
    expect(built.fileName).toBe("Rev 0 Pump room.pdf");
    expect(pdf.info.Title).toBe("Rev 0 Pump room");
    expect(pdf.info.Subject).toBe("Revision 0");
    expect(pdf.info.Keywords).toBe("Rev 0");
  });

  it("says so in the properties when the PDF is a draft", () => {
    expect(pdfProperties({ identity: IDENTITY, draft: true })).toMatchObject({
      subject: "Document SK-001, Revision B, DRAFT with unissued changes",
      keywords: "SK-001, Rev B, DRAFT",
    });
    expect(
      pdfProperties({ identity: { number: null, revision: null, title: "Sketch" }, draft: true }),
    ).toMatchObject({ title: "Sketch", subject: "DRAFT with unissued changes", keywords: "DRAFT" });
  });
});

describe("the DRAFT mark (REV-9)", () => {
  const elements = [sheet("a", "A4", "portrait", 1), sheet("b", "A3", "landscape", 2, { x: 2000 })];

  it("is on every page of a PDF of unissued changes, as real text", async () => {
    const { built, read: pdf } = await build(elements, true);
    expect(pdf.pages.map((page) => page.text)).toEqual(["DRAFT", "DRAFT"]);
    expect(built.fileName).toBe("SK-001 Rev B Inlet manifold DRAFT.pdf");
  });

  it("is on no page of an issued PDF", async () => {
    const { read: pdf } = await build(elements, false);
    expect(pdf.pages.map((page) => page.text)).toEqual(["", ""]);
  });
});
