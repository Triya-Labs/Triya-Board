import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import type { DocumentIdentity } from "@/core/fileName";
import type { SceneElement } from "@/core/sheets";
import { buildPdf, pdfProperties } from "./document";
import type { FakeCanvas } from "./testSupport";
import {
  deepPng,
  fakeCanvas,
  fakeTextTools,
  image,
  jpegFile,
  pngFile,
  shape,
  sheet,
  text,
} from "./testSupport";
import { NoSheetsError } from "./types";

const IDENTITY: DocumentIdentity = { number: "SK-001", revision: "B", title: "Inlet manifold" };

const OPERATOR_NAMES = new Map(Object.entries(OPS).map(([name, code]) => [code, name]));

/** Reads a generated PDF back with pdf.js: its pages, its properties, its text and what draws it. */
async function read(bytes: ArrayBuffer) {
  const task = getDocument({
    data: new Uint8Array(bytes.slice(0)),
    useSystemFonts: false,
    verbosity: 0,
  });
  const document = await task.promise;
  const pages: {
    width: number;
    height: number;
    text: string;
    lines: string[];
    /** How many times a picture is painted. */
    images: number;
    /** What draws the page, in order: "shape" for a path, "image", "text". */
    drawing: string[];
  }[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const page = await document.getPage(number);
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
    const content = await page.getTextContent({ disableNormalization: true });
    const lines = content.items.flatMap((item) => ("str" in item && item.str ? [item.str] : []));
    const operators = await page.getOperatorList();
    const drawing: string[] = [];
    for (const code of operators.fnArray) {
      const name = OPERATOR_NAMES.get(code);
      const kind =
        name === "paintImageXObject"
          ? "image"
          : name === "showText" || name === "showSpacedText"
            ? "text"
            : name === "constructPath"
              ? "shape"
              : undefined;
      if (kind && drawing.at(-1) !== kind) drawing.push(kind);
    }
    pages.push({
      width: x1 - x0,
      height: y1 - y0,
      text: lines.join(""),
      lines,
      images: operators.fnArray.filter((code) => code === OPS.paintImageXObject).length,
      drawing,
    });
  }
  const { info } = await document.getMetadata();
  await task.destroy();
  return { pages, info: info as Record<string, unknown> };
}

async function build(
  elements: readonly SceneElement[],
  options: { draft?: boolean; identity?: DocumentIdentity; canvas?: FakeCanvas } = {},
) {
  const canvas = options.canvas ?? fakeCanvas();
  const built = await buildPdf(
    {
      elements,
      identity: options.identity ?? IDENTITY,
      draft: options.draft ?? false,
      tools: canvas.tools,
    },
    canvas.options,
  );
  return { built, canvas, read: await read(built.bytes) };
}

const ids = (elements: readonly SceneElement[]) => elements.map((element) => element.id);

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
      text("note-big", 300, 300, "Flange", { fontSize: 50 }),
      sheet("exact", "A4", "landscape", 2, { x: 9000 }),
      shape("on-exact", 9100, 100),
      text("note-exact", 9300, 300, "Flange", { fontSize: 20 }),
    ];
    const { read: pdf, canvas } = await build(elements);
    for (const page of pdf.pages) {
      expect(page.width).toBeCloseTo((297 / 25.4) * 72, 2);
      expect(page.height).toBeCloseTo((210 / 25.4) * 72, 2);
    }
    // The drawing is handed over in the frame's own measure and laid onto the page whole.
    const [big, exact] = canvas.vectorised;
    expect(big?.frame.width).toBeCloseTo((exact?.frame.width ?? 0) * 2.5);
    expect(pdf.pages.map((page) => page.text)).toEqual(["Flange", "Flange"]);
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
    const { built, canvas } = await build(elements);
    expect(canvas.vectorised.map((request) => ids(request.elements))).toEqual([
      ["under", "over", "crossing"],
      ["on-two"],
    ]);
    expect(canvas.vectorised.map((request) => request.frame.id)).toEqual(["one", "two"]);
    expect(built.pages.map((page) => page.drawn.map((element) => element.elementId))).toEqual([
      ["under", "over", "crossing"],
      ["on-two"],
    ]);
  });

  it("leaves the page of an empty sheet blank", async () => {
    const { canvas, read: pdf } = await build([sheet("empty", "A4", "portrait", 1)]);
    expect(canvas.vectorised).toEqual([]);
    expect(canvas.rasterised).toEqual([]);
    // Only the white paper.
    expect(pdf.pages.map((page) => page.drawing)).toEqual([["shape"]]);
  });

  it("refuses a board without a sheet", async () => {
    const canvas = fakeCanvas();
    await expect(
      buildPdf(
        { elements: [shape("a", 0, 0)], identity: IDENTITY, draft: false, tools: canvas.tools },
        canvas.options,
      ),
    ).rejects.toBeInstanceOf(NoSheetsError);
  });

  it("reports its progress page by page", async () => {
    const progress: string[] = [];
    const canvas = fakeCanvas();
    await buildPdf(
      {
        elements: [sheet("a", "A4", "portrait", 1), sheet("b", "A4", "portrait", 2, { x: 2000 })],
        identity: IDENTITY,
        draft: false,
        tools: canvas.tools,
        onProgress: (done, total) => progress.push(`${done}/${total}`),
      },
      canvas.options,
    );
    expect(progress).toEqual(["1/2", "2/2"]);
  });
});

describe("what draws what (OUT-1, OUT-5)", () => {
  it("draws shapes as shapes and text as text, and no picture at all", async () => {
    const elements = [
      sheet("s", "A4", "landscape", 1),
      shape("box", 100, 100),
      shape("ring", 200, 100, 50, 50, "ellipse"),
      text("note", 100, 300, "Flange fitting\noffice profile"),
      shape("stroke", 300, 300, 80, 40, "freedraw"),
    ];
    const { built, canvas, read: pdf } = await build(elements);
    expect(built.pages[0]?.drawn).toEqual([
      { elementId: "box", type: "rectangle", emitter: "vector" },
      { elementId: "ring", type: "ellipse", emitter: "vector" },
      { elementId: "note", type: "text", emitter: "text" },
      { elementId: "stroke", type: "freedraw", emitter: "vector" },
    ]);
    // Neighbours of a kind are drawn together; the order things lie over each other in is kept.
    expect(canvas.vectorised.map((request) => ids(request.elements))).toEqual([
      ["box", "ring"],
      ["stroke"],
    ]);
    expect(canvas.rasterised).toEqual([]);
    expect(pdf.pages[0]?.lines).toEqual(["Flange fitting", "office profile"]);
    expect(pdf.pages[0]?.drawing).toEqual(["shape", "text", "shape"]);
    expect(built.engine).toBe("vector-1");
  });

  it("draws as a picture only the one element that needs it (the PDF's own operators say so)", async () => {
    const elements = [
      sheet("s", "A4", "landscape", 1),
      shape("box", 100, 100),
      text("before", 100, 300, "Valve V-101"),
      // No bundled font has this sign: the canvas draws it in a font of the device.
      text("odd", 100, 400, "Checked ✅"),
      text("after", 100, 500, "Pump P-101"),
      shape("ring", 400, 100, 50, 50, "ellipse"),
    ];
    const { built, canvas, read: pdf } = await build(elements);
    expect(built.pages[0]?.drawn.map((element) => [element.elementId, element.emitter])).toEqual([
      ["box", "vector"],
      ["before", "text"],
      ["odd", "raster"],
      ["after", "text"],
      ["ring", "vector"],
    ]);
    expect(built.pages[0]?.drawn[2]?.reason).toBe('no bundled font has "✅"');

    // One picture in the whole PDF, and it shows that element alone, with a margin, not the sheet.
    expect(canvas.rasterised).toHaveLength(1);
    const [picture] = canvas.rasterised;
    expect(ids(picture?.elements ?? [])).toEqual(["odd"]);
    expect(picture).toMatchObject({ format: "png", background: false });
    expect(picture?.frame.width).toBeLessThan(400);
    expect(picture?.frame.height).toBeLessThan(120);

    // In the page's own operators: shapes, text, the one picture with its unseen text, text, shapes.
    expect(pdf.pages[0]?.drawing).toEqual(["shape", "text", "image", "text", "shape"]);
    expect(pdf.pages[0]?.images).toBe(1);
    // Every line is in the PDF as text, the one under the picture too.
    expect(pdf.pages[0]?.lines).toEqual(["Valve V-101", "Checked ✅", "Pump P-101"]);
  });

  it("draws text as a picture when the canvas sets it to another width than the font gives", async () => {
    const texts = fakeTextTools({ widen: (line) => (line.startsWith("Odd") ? 1.03 : 1) });
    const elements = [
      sheet("s", "A4", "landscape", 1),
      text("fine", 100, 100, "Fine line", { measure: texts.measure }),
      text("odd", 100, 200, "Odd line", { measure: texts.measure }),
    ];
    const { built, read: pdf } = await build(elements, { canvas: fakeCanvas({ text: texts }) });
    expect(built.pages[0]?.drawn.map((element) => element.emitter)).toEqual(["text", "raster"]);
    expect(built.pages[0]?.drawn[1]?.reason).toMatch(/another width/);
    expect(pdf.pages[0]?.lines).toEqual(["Fine line", "Odd line"]);
  });

  it("cuts an arrow open behind its label, and draws that arrow by itself", async () => {
    const label = { ...text("label", 180, 190, "to P-101"), containerId: "arrow" };
    const arrow = {
      ...shape("arrow", 100, 200, 300, 0, "arrow"),
      boundElements: [{ id: "label", type: "text" }],
    };
    const elements = [sheet("s", "A4", "landscape", 1), shape("box", 50, 150), arrow, label];
    const { built, canvas } = await build(elements);
    expect(canvas.vectorised.map((request) => ids(request.elements))).toEqual([["box"], ["arrow"]]);
    expect(built.pages[0]?.drawn.map((element) => element.emitter)).toEqual([
      "vector",
      "vector",
      "text",
    ]);
    // The page with a hole in it, by the even-odd rule: the label's own box.
    const raw = new TextDecoder("latin1").decode(
      (
        await buildPdf(
          { elements, identity: IDENTITY, draft: false, tools: fakeCanvas().tools },
          { ...fakeCanvas().options, compress: false },
        )
      ).bytes,
    );
    expect(raw).toMatch(/0 0 841\.8898 595\.2756 re\n135 434\.0256 [\d.]+ 18\.75 re\nW\* n/);
  });

  it("draws a half-clear arrow with a label as a picture, with the label there but unseen", async () => {
    const label = { ...text("label", 180, 190, "to P-101"), containerId: "arrow" };
    const arrow = {
      ...shape("arrow", 100, 200, 300, 0, "arrow"),
      opacity: 50,
      boundElements: [{ id: "label", type: "text" }],
    };
    const { built, canvas } = await build([sheet("s", "A4", "landscape", 1), arrow, label]);
    expect(built.pages[0]?.drawn).toMatchObject([
      {
        elementId: "arrow",
        emitter: "raster",
        reason: expect.stringMatching(/blended as a whole/),
      },
      { elementId: "label", emitter: "text" },
    ]);
    expect(canvas.rasterised[0]?.elements).toMatchObject([
      { id: "arrow", opacity: 50 },
      { id: "label", opacity: 0 },
    ]);
  });
});

describe("pictures on the board (OUT-1)", () => {
  const countImages = (bytes: ArrayBuffer) =>
    new TextDecoder("latin1").decode(bytes).match(/\/Subtype \/Image/g)?.length ?? 0;

  it("embeds a picture's file once, however many sheets and elements show it", async () => {
    const canvas = fakeCanvas({ images: { photo: jpegFile(), logo: pngFile() } });
    const elements = [
      sheet("one", "A4", "landscape", 1),
      image("a", "photo", 100, 100),
      image("b", "photo", 300, 100, { angle: 0.4, opacity: 60 }),
      image("logo-1", "logo", 500, 100),
      sheet("two", "A4", "landscape", 2, { x: 3000 }),
      image("c", "photo", 3100, 100, { scale: [-1, 1] }),
      image("logo-2", "logo", 3300, 100, {
        crop: { x: 2, y: 1, width: 4, height: 3, naturalWidth: 8, naturalHeight: 6 },
      }),
      sheet("three", "A4", "landscape", 3, { x: 6000 }),
      image("d", "photo", 6100, 100),
    ];
    const { built, read: pdf } = await build(elements, { canvas });
    expect(built.pages.flatMap((page) => page.drawn.map((element) => element.emitter))).toEqual(
      Array.from({ length: 6 }, () => "image"),
    );
    expect(pdf.pages.map((page) => page.images)).toEqual([3, 2, 1]);
    // Two files, six uses, three pages: two image objects in the PDF. (The PNG's see-through
    // part is a second object of its own, as PDF holds it.)
    expect(countImages(built.bytes)).toBe(3);
    expect(canvas.rasterised).toEqual([]);
  });

  it("draws a picture the PDF cannot hold as it is as a picture of itself, and says why", async () => {
    const canvas = fakeCanvas({
      images: {
        drawing: { mimeType: "image/svg+xml", dataURL: "data:image/svg+xml;base64,PHN2Zy8+" },
        deep: {
          mimeType: "image/png",
          dataURL: `data:image/png;base64,${btoa(String.fromCharCode(...deepPng()))}`,
        },
        photo: jpegFile(),
      },
    });
    const elements = [
      sheet("s", "A4", "landscape", 1),
      image("svg", "drawing", 100, 100),
      image("deep", "deep", 200, 100),
      image("round", "photo", 300, 100, { roundness: { type: 3 } }),
      image("missing", "nowhere", 400, 100),
      image("fine", "photo", 500, 100),
    ];
    const { built } = await build(elements, { canvas });
    expect(built.pages[0]?.drawn.map((element) => [element.emitter, element.reason])).toEqual([
      ["raster", "a PDF cannot hold a picture of the kind image/svg+xml"],
      ["raster", "the PNG has 16 bits a colour"],
      ["raster", "the picture has rounded corners"],
      ["raster", "the picture has not loaded"],
      ["image", undefined],
    ]);
    expect(canvas.rasterised.map((request) => ids(request.elements))).toEqual([
      ["svg"],
      ["deep"],
      ["round"],
      ["missing"],
    ]);
  });
});

describe("file name and properties (OUT-3)", () => {
  it("names the file from number, revision and title", async () => {
    const { built } = await build([sheet("a", "A4", "portrait", 1)]);
    expect(built.fileName).toBe("SK-001 Rev B Inlet manifold.pdf");
    expect(built.engine).toBe("vector-1");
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
    const { built, read: pdf } = await build([sheet("a", "A4", "portrait", 1)], { identity });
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
  const elements = [
    sheet("a", "A4", "portrait", 1),
    text("note", 100, 100, "Flange"),
    sheet("b", "A3", "landscape", 2, { x: 2000 }),
  ];

  it("is on every page of a PDF of unissued changes, as real text, over what is drawn", async () => {
    const { built, read: pdf } = await build(elements, { draft: true });
    expect(pdf.pages.map((page) => page.lines)).toEqual([["Flange", "DRAFT"], ["DRAFT"]]);
    expect(built.fileName).toBe("SK-001 Rev B Inlet manifold DRAFT.pdf");
  });

  it("is on no page of an issued PDF", async () => {
    const { read: pdf } = await build(elements, { draft: false });
    expect(pdf.pages.map((page) => page.text)).toEqual(["Flange", ""]);
  });
});
