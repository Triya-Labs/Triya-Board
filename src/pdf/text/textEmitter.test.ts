import { jsPDF } from "jspdf";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import type { SceneElement, SheetInfo } from "@/core/sheets";
import { listSheets } from "@/core/sheets";
import { PdfObjects } from "../pdfObjects";
import { FONT, fakeTextTools, latinFont, loadedFont, sheet, text } from "../testSupport";
import type { TextTools } from "../types";
import { openFont } from "./openFont";
import type { ShapedLine } from "./shape";
import { shapeLine } from "./shape";
import { drawnSizes, inPageOrder, placeOnWholePixels, TextEmitter } from "./textEmitter";

/** A line shaped word by word in one font file. */
function layoutLine(line: string, font: ReturnType<typeof latinFont>["font"]): ShapedLine {
  const loaded = { url: "test", font };
  const result = shapeLine(line, () => loaded, "words");
  if (!result.ok) throw new Error(result.reason);
  return result.line;
}

const FRAME = sheet("s", "A4", "landscape", 1);
const SHEET = listSheets([FRAME])[0] as SheetInfo;
const POINTS_PER_UNIT = 0.75;

interface Item {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly size: number;
  readonly transform: readonly number[];
}

/** Draws text elements onto an A4 landscape page and reads the PDF back with pdf.js. */
async function drawAndRead(elements: readonly SceneElement[], tools: TextTools = fakeTextTools()) {
  const doc = new jsPDF({
    unit: "pt",
    format: [SHEET.paper.width, SHEET.paper.height],
    orientation: "l",
  });
  const emitter = new TextEmitter(tools, new PdfObjects(doc));
  await emitter.plan(elements);
  const problems = elements.map((element) => emitter.problem(element));
  const drawable = elements.filter((element) => emitter.problem(element) === undefined);
  if (drawable.length > 0) emitter.draw(drawable, SHEET);
  for (const element of elements) {
    if (emitter.problem(element) !== undefined) emitter.drawHidden(element, SHEET);
  }
  const bytes = doc.output("arraybuffer");
  const task = getDocument({
    data: new Uint8Array(bytes.slice(0)),
    useSystemFonts: false,
    verbosity: 0,
  });
  const document = await task.promise;
  const page = await document.getPage(1);
  const content = await page.getTextContent({ disableNormalization: true });
  const items: Item[] = content.items.flatMap((item) =>
    "str" in item && item.str !== ""
      ? [
          {
            text: item.str,
            x: item.transform[4] ?? 0,
            y: item.transform[5] ?? 0,
            width: item.width,
            size: Math.hypot(item.transform[0] ?? 0, item.transform[1] ?? 0),
            transform: item.transform as number[],
          },
        ]
      : [],
  );
  await task.destroy();
  return { items, problems, emitter, bytes };
}

describe("the font metric test (OUT-1, ARCHITECTURE §8.2)", () => {
  // A line that kerns, joins letters and uses figures and signs.
  const SAMPLE = 'AV To office fitting 0123456789 3/4 -> != (Wave) "quoted" WAVY, Type.';

  it.each(Object.keys(FONT).filter((family) => family !== "Helvetica"))(
    "%s: the PDF gives every glyph the advance the canvas's font file gives it",
    async (family) => {
      const fontFamily = FONT[family as keyof typeof FONT];
      const tools = fakeTextTools();
      const element = text("t", 40, 40, SAMPLE, { fontFamily, fontSize: 20 });
      const { emitter, problems, items } = await drawAndRead([element], tools);
      expect(problems).toEqual([undefined]);

      const embedded = emitter.embeddedFonts();
      expect(embedded.size).toBeGreaterThan(0);
      let glyphs = 0;
      for (const [url, { glyphs: drawn, file }] of embedded) {
        const { font } = loadedFont(url);
        const inPdf = openFont(file);
        for (const glyph of drawn) {
          glyphs += 1;
          const own = font.getGlyph(glyph.glyphId).advanceWidth;
          // 1. The width the PDF states for the glyph is the font file's own advance.
          expect(glyph.width, `stated width of "${glyph.text}"`).toBeCloseTo(
            (own * 1000) / font.unitsPerEm,
            9,
          );
          // 2. So is the advance in the font file that is embedded.
          expect(
            inPdf.getGlyph(glyph.subsetGlyph).advanceWidth,
            `embedded advance of "${glyph.text}"`,
          ).toBe(Math.round(own));
        }
      }
      expect(glyphs).toBeGreaterThan(30);

      // 3. And a reader lays the line out as wide as the canvas measures it.
      const style = [...(await tools.prepare([element])).values()][0];
      const onCanvas = tools.measure(`20px ${style?.fontFamily}`, SAMPLE);
      const first = items[0];
      const last = items.at(-1);
      expect(items.map((item) => item.text).join("")).toBe(SAMPLE);
      expect((last?.x ?? 0) + (last?.width ?? 0) - (first?.x ?? 0)).toBeCloseTo(
        onCanvas * POINTS_PER_UNIT,
        1,
      );
    },
  );

  it("draws Helvetica, a font of the device, with the font Excalidraw stands in for it", async () => {
    const element = text("t", 40, 40, "Helvetica line", { fontFamily: FONT.Helvetica });
    const { problems, emitter } = await drawAndRead([element]);
    expect(problems).toEqual([undefined]);
    expect([...emitter.embeddedFonts().keys()]).toEqual([latinFont("Liberation Sans").url]);
  });
});

describe("text as the canvas sets it", () => {
  it("starts each line where the canvas does, at the size it has on paper", async () => {
    const tools = fakeTextTools();
    const element = text("t", 100, 200, "First line\nSecond", { fontSize: 20 });
    const { items } = await drawAndRead([element], tools);
    expect(items.map((item) => item.text)).toEqual(["First line", "Second"]);
    const { font } = latinFont("Nunito");
    const baseline = (20 * 1.25 + (20 * (font.ascent + font.descent)) / font.unitsPerEm) / 2;
    const [first, second] = items;
    expect(first?.x).toBeCloseTo(100 * POINTS_PER_UNIT, 3);
    expect(first?.y).toBeCloseTo(SHEET.paper.height - (200 + baseline) * POINTS_PER_UNIT, 3);
    expect(second?.y).toBeCloseTo(SHEET.paper.height - (200 + 25 + baseline) * POINTS_PER_UNIT, 3);
    expect(first?.size).toBeCloseTo(15, 6);
  });

  it("sets centred and right-hand lines by the width the canvas gives them", async () => {
    const tools = fakeTextTools();
    const wide = "A much longer line of text";
    const centred = text("c", 100, 100, `${wide}\nshort`, { textAlign: "center" });
    const right = text("r", 100, 300, `${wide}\nshort`, { textAlign: "right" });
    const { items } = await drawAndRead([centred, right], tools);
    const short = tools.measure("20px Nunito", "short");
    expect(items.map((item) => item.text).join("|")).toContain("short");
    const shorts = items.filter((item) => item.text === "short");
    expect(shorts[0]?.x).toBeCloseTo((100 + (centred.width - short) / 2) * POINTS_PER_UNIT, 3);
    expect(shorts[1]?.x).toBeCloseTo((100 + right.width - short) * POINTS_PER_UNIT, 3);
    // The widest line starts at the element's left edge whatever the alignment.
    expect(items[0]?.x).toBeCloseTo(100 * POINTS_PER_UNIT, 3);
  });

  it("turns text about the middle of its element", async () => {
    const element = text("t", 100, 100, "Turned", { angle: Math.PI / 2 });
    const { items } = await drawAndRead([element]);
    const [a = 0, b = 0, c = 0, d = 0] = items[0]?.transform ?? [];
    // A quarter turn clockwise on the canvas: the baseline runs down the page.
    expect(a / 15).toBeCloseTo(0, 6);
    expect(b / 15).toBeCloseTo(-1, 6);
    expect(c / 15).toBeCloseTo(1, 6);
    expect(d / 15).toBeCloseTo(0, 6);
  });

  it("keeps joined letters as the letters that were typed", async () => {
    // Nunito joins "fi" into one glyph; the PDF must still say "f", "i".
    const { font } = latinFont("Nunito");
    const joined = font.layout("fi").glyphs;
    expect(joined).toHaveLength(1);
    const { items, problems } = await drawAndRead([text("t", 40, 40, "office fitting")]);
    expect(problems).toEqual([undefined]);
    expect(items.map((item) => item.text).join("")).toBe("office fitting");
  });

  it("gives back each character as typed where two share one glyph", async () => {
    const { items } = await drawAndRead([
      text("t", 40, 40, "A-1 A‐1 µ μ", { fontFamily: FONT["Liberation Sans"] }),
    ]);
    expect(items.map((item) => item.text).join("")).toBe("A-1 A‐1 µ μ");
  });

  it("leaves an empty line empty and keeps the lines after it in place", async () => {
    const { items } = await drawAndRead([text("t", 40, 40, "One\n\nThree")]);
    expect(items.map((item) => item.text)).toEqual(["One", "Three"]);
    expect((items[0]?.y ?? 0) - (items[1]?.y ?? 0)).toBeCloseTo(2 * 25 * POINTS_PER_UNIT, 3);
  });

  it("follows a canvas that sets type in 64ths of a pixel", async () => {
    expect(drawnSizes(20)).toEqual([20]);
    expect(drawnSizes(25.6)).toEqual([25.6, 25.59375]);
    expect(drawnSizes(25.7)).toEqual([25.7, 25.6875, 25.703125]);

    // A long line at 25.6 is 0.09 px shorter on such a canvas: more than a font's rounding.
    const tools = fakeTextTools({ drawnSize: (size) => Math.floor(size * 64) / 64 });
    const line = "A long line of text that shows the difference in its width";
    const element = text("t", 40, 40, line, { fontSize: 25.6, measure: tools.measure });
    const { problems, items } = await drawAndRead([element], tools);
    expect(problems).toEqual([undefined]);
    expect(items[0]?.size).toBeCloseTo(25.59375 * POINTS_PER_UNIT, 3);
  });

  it("puts each glyph where a canvas that sets type on whole pixels has it", async () => {
    // Chromium's headless shell: "u" at 16 px is 8.768 px in the font and 8 on the canvas.
    const tools = fakeTextTools({ wholePixels: (step) => Math.round(step) });
    const line = "Untitled sketch";
    const element = text("t", 100, 200, line, {
      fontSize: 16,
      textAlign: "center",
      measure: tools.measure,
    });
    const { problems, items, emitter } = await drawAndRead([element], tools);
    expect(problems).toEqual([undefined]);
    expect(items.map((item) => item.text).join("")).toBe(line);
    // The line is as wide as the canvas has it, and centred by that width.
    const onCanvas = tools.measure("16px Nunito", line);
    expect(Number.isInteger(onCanvas)).toBe(true);
    const unrounded = fakeTextTools().measure("16px Nunito", line);
    expect(Math.abs(onCanvas - unrounded)).toBeGreaterThan(0.5);
    expect(items[0]?.x).toBeCloseTo((100 + (element.width - onCanvas) / 2) * POINTS_PER_UNIT, 3);
    expect(emitter.problem(element)).toBeUndefined();
  });

  it("places glyphs by the canvas's measure: where a prefix of the line ends", () => {
    const { font } = latinFont("Nunito");
    const tools = fakeTextTools({ wholePixels: (step) => Math.floor(step) });
    const measure = (part: string) => tools.measure("16px Nunito", part);
    const line = layoutLine("Pump", font);
    const placed = placeOnWholePixels(line, 16, measure);
    expect(placed).toBeDefined();
    const starts = placed?.glyphs.map((glyph) => glyph.x * 16);
    expect(starts).toEqual([0, measure("P"), measure("Pu"), measure("Pum")]);
    expect((placed?.width ?? 0) * 16).toBe(measure("Pump"));
  });

  it("does not follow a whole-pixel canvas that drew some other font", () => {
    const { font } = latinFont("Nunito");
    const line = layoutLine("Pump", font);
    // Steps that are whole pixels, but each four pixels wider than the font's: more than
    // a pixel and 0.15 em at 16 px.
    const tools = fakeTextTools({ wholePixels: (step) => Math.round(step) + 4 });
    expect(placeOnWholePixels(line, 16, (part) => tools.measure("16px Nunito", part))).toBe(
      undefined,
    );
    // Widths that are not whole pixels are not this kind of canvas.
    const fractional = fakeTextTools();
    expect(
      placeOnWholePixels(line, 16, (part) => fractional.measure("16px Nunito", part)),
    ).toBeUndefined();
  });

  it("writes colour and opacity", async () => {
    const element = text("t", 40, 40, "Red", { strokeColor: "#e03131", opacity: 50 });
    const doc = new jsPDF({
      unit: "pt",
      format: [SHEET.paper.width, SHEET.paper.height],
      orientation: "l",
      compress: false,
    });
    const emitter = new TextEmitter(fakeTextTools(), new PdfObjects(doc));
    await emitter.plan([element]);
    emitter.draw([element], SHEET);
    const raw = new TextDecoder("latin1").decode(doc.output("arraybuffer"));
    expect(raw).toContain("0.8784 0.1922 0.1922 rg");
    expect(raw).toContain("/TbA500 gs");
    expect(raw).toContain("/TbA500 << /ca 0.5 /CA 0.5 >>");
  });
});

describe("text the engine cannot place glyph by glyph", () => {
  it("says why, for each kind", async () => {
    const tools = fakeTextTools({ widen: (line) => (line === "Wider" ? 1.02 : 1) });
    const elements = [
      text("emoji", 40, 40, "Done ✅"),
      text("arabic", 40, 80, "مضخة"),
      text("marks", 40, 120, "é"),
      text("wider", 40, 160, "Wider", { measure: tools.measure }),
      { ...text("colour", 40, 200, "Odd colour"), strokeColor: "rgb(1, 2, 3)" },
      { id: "broken", type: "text", x: 0, y: 0, width: 10, height: 10 },
      text("fine", 40, 240, "Fine"),
    ];
    const { problems } = await drawAndRead(elements, tools);
    expect(problems).toEqual([
      'no bundled font has "✅"',
      "the text has marks or a direction the engine does not place glyph by glyph",
      "the text has marks or a direction the engine does not place glyph by glyph",
      "the canvas sets the line to another width than the font's own tables give",
      "the colour is not a plain one",
      "the text element is incomplete",
      undefined,
    ]);
  });

  it("lays the text under its picture: in place, as wide as the canvas has it, and unseen", async () => {
    const tools = fakeTextTools();
    const element = text("t", 100, 200, "Checked ✅\nsecond ✅ line", { textAlign: "right" });
    const doc = new jsPDF({
      unit: "pt",
      format: [SHEET.paper.width, SHEET.paper.height],
      orientation: "l",
      compress: false,
    });
    const emitter = new TextEmitter(tools, new PdfObjects(doc));
    await emitter.plan([element]);
    emitter.drawHidden(element, SHEET);
    const raw = new TextDecoder("latin1").decode(doc.output("arraybuffer"));
    // Text that is neither filled nor stroked.
    expect(raw).toContain("3 Tr");

    const { items } = await drawAndRead([element], tools);
    expect(items.map((item) => item.text)).toEqual(["Checked ✅", "second ✅ line"]);
    const font = "20px Nunito, Segoe UI Emoji";
    const widths = ["Checked ✅", "second ✅ line"].map((line) => tools.measure(font, line));
    items.forEach((item, index) => {
      expect(item.width).toBeCloseTo((widths[index] ?? 0) * POINTS_PER_UNIT, 2);
      expect(item.x).toBeCloseTo((100 + element.width - (widths[index] ?? 0)) * POINTS_PER_UNIT, 3);
    });
  });

  it("holds words that run right to left in the order they stand on the page", () => {
    expect(inPageOrder("Pump P-101")).toBe("Pump P-101");
    expect(inPageOrder("אבג")).toBe("גבא");
    expect(inPageOrder("Hebrew: אבג דה / Arabic: مضخة")).toBe("Hebrew: הד גבא / Arabic: ةخضم");
  });

  it("reads each font file once, however many elements use it", async () => {
    const tools = fakeTextTools();
    const elements = [
      text("a", 40, 40, "Pump"),
      text("b", 40, 80, "Valve"),
      text("c", 40, 120, "Pump"),
    ];
    await drawAndRead(elements, tools);
    expect(new Set(tools.loaded).size).toBe(tools.loaded.length);
    // Only files of the family in use are read.
    expect(tools.loaded.every((url) => url.includes("/Nunito/"))).toBe(true);
    expect(loadedFont(tools.loaded[0] ?? "")).toBeDefined();
  });
});
