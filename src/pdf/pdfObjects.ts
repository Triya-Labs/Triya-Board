import type { jsPDF } from "jspdf";

/**
 * Objects the engine writes into the PDF itself, beside what jsPDF writes: the text of a page
 * as a form (a piece of page content with its own list of fonts) and the fonts those forms use.
 * jsPDF only embeds fonts it has read itself, and it cannot place glyphs one by one, which is
 * what text that matches the canvas needs (ARCHITECTURE §8.1). So the text emitter writes its
 * own fonts and content, and this module hooks them into the file jsPDF produces, through the
 * events jsPDF gives its own plugins.
 */

/** Numbers as PDF content writes them: plain decimals, no exponent, no trailing zeros. */
export function num(value: number): string {
  if (!Number.isFinite(value)) throw new Error("A length in the PDF is not a number");
  const fixed = value.toFixed(4);
  const trimmed = fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
  return trimmed === "-0" ? "0" : trimmed;
}

/** Bytes as the string of single-byte characters jsPDF writes streams from. */
export function binaryString(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return text;
}

/** A PDF name: letters and digits as they are, anything else written by its code. */
export function pdfName(text: string): string {
  return [...text]
    .map((character) =>
      /[A-Za-z0-9+_.-]/.test(character)
        ? character
        : `#${(character.codePointAt(0) ?? 0).toString(16).padStart(2, "0").slice(-2)}`,
    )
    .join("");
}

/** What jsPDF hands a plugin for writing objects. */
export interface ObjectWriter {
  /** Starts a new object and answers with its number. */
  newObject(): number;
  /** Writes a line of the object. */
  out(text: string): void;
  /** Writes a dictionary and a stream, packed as the document is. */
  stream(objectId: number, entries: readonly (readonly [string, string])[], data: string): void;
}

/** A font the engine embeds. It is written once, when the document is put together. */
export interface WritableFont {
  /** The name forms call the font by: "TbF1". */
  readonly resourceName: string;
  /** Writes the font's objects and answers with the number of the font object itself. */
  write(writer: ObjectWriter): number;
}

interface Form {
  readonly name: string;
  readonly content: string;
  readonly width: number;
  readonly height: number;
  readonly fonts: ReadonlySet<WritableFont>;
  /** Opacities the content sets, each under the name `alphaName` gives it. */
  readonly alphas: ReadonlySet<number>;
}

/** The name a form's content calls an opacity by. */
export function alphaName(alpha: number): string {
  return `TbA${Math.round(alpha * 1000)}`;
}

interface JsPdfInternals {
  write(...parts: string[]): void;
  newObject(): number;
  putStream(options: {
    data: string;
    objectId: number;
    additionalKeyValues: { key: string; value: string }[];
  }): void;
  events: { subscribe(event: string, handler: () => void): void };
}

export class PdfObjects {
  private readonly forms: Form[] = [];
  private readonly written = new Map<string, number>();
  private readonly internal: JsPdfInternals;

  constructor(doc: jsPDF) {
    this.internal = doc.internal as unknown as JsPdfInternals;
    // The forms are XObjects, like pictures: jsPDF writes its own, then asks its plugins.
    this.internal.events.subscribe("putResources", () => this.writeObjects());
    this.internal.events.subscribe("putXobjectDict", () => {
      for (const form of this.forms) {
        const objectId = this.written.get(form.name);
        if (objectId !== undefined) this.internal.write(`/${form.name} ${objectId} 0 R`);
      }
    });
  }

  /** Writes raw content onto the page jsPDF is on. */
  content(...lines: string[]): void {
    for (const line of lines) this.internal.write(line);
  }

  /**
   * Puts content on the current page as a form of the page's size. The content is written in
   * PDF's own measure: points from the bottom-left corner.
   */
  drawForm(form: Omit<Form, "name">): void {
    const name = `TbX${this.forms.length + 1}`;
    this.forms.push({ ...form, name });
    this.internal.write("q", `/${name} Do`, "Q");
  }

  private writeObjects(): void {
    const { internal } = this;
    const writer: ObjectWriter = {
      newObject: () => internal.newObject(),
      out: (text) => internal.write(text),
      stream: (objectId, entries, data) => {
        internal.putStream({
          data,
          objectId,
          additionalKeyValues: entries.map(([key, value]) => ({ key, value })),
        });
        internal.write("endobj");
      },
    };
    const fontIds = new Map<WritableFont, number>();
    for (const form of this.forms) {
      for (const font of form.fonts) {
        if (!fontIds.has(font)) fontIds.set(font, font.write(writer));
      }
    }
    for (const form of this.forms) {
      const fonts = [...form.fonts]
        .map((font) => `/${font.resourceName} ${fontIds.get(font)} 0 R`)
        .join(" ");
      const alphas = [...form.alphas]
        .map((alpha) => `/${alphaName(alpha)} << /ca ${num(alpha)} /CA ${num(alpha)} >>`)
        .join(" ");
      const objectId = writer.newObject();
      writer.stream(
        objectId,
        [
          ["Type", "/XObject"],
          ["Subtype", "/Form"],
          ["BBox", `[0 0 ${num(form.width)} ${num(form.height)}]`],
          ["Resources", `<< /Font << ${fonts} >> /ExtGState << ${alphas} >> >>`],
        ],
        form.content,
      );
      this.written.set(form.name, objectId);
    }
  }
}
