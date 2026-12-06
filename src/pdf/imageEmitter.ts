import type { jsPDF } from "jspdf";
import { GState } from "jspdf";
import type { SceneElement, SheetInfo } from "@/core/sheets";
import type { PdfObjects } from "./pdfObjects";
import { num } from "./pdfObjects";
import type { SourceImage } from "./types";

/**
 * The image emitter (OUT-1: "images are embedded"): a PNG or JPEG on the board goes into the
 * PDF as the file it is, not as a new picture of it, and once for the whole document however
 * often and on however many sheets it is used. Where it lies, its turn, a mirroring and a crop
 * are a matter of how the one embedded picture is placed.
 */

/** The fields of an image element this reads. */
interface ImageElement extends SceneElement {
  readonly fileId?: string | null;
  readonly status?: string;
  readonly scale?: readonly [number, number];
  readonly crop?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly naturalWidth: number;
    readonly naturalHeight: number;
  } | null;
  readonly roundness?: unknown;
  readonly opacity?: number;
}

export function dataUrlBytes(dataURL: string): Uint8Array | undefined {
  const match = /^data:[^,]*;base64,(.*)$/s.exec(dataURL);
  if (!match?.[1]) return undefined;
  try {
    return Uint8Array.from(atob(match[1]), (character) => character.charCodeAt(0));
  } catch {
    return undefined;
  }
}

const be16 = (bytes: Uint8Array, at: number) => ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0);

/**
 * Why a JPEG cannot go into the PDF as it is, or undefined when it can. A PDF shows a JPEG's
 * pixels as they are stored: it does not turn the picture by its Exif data as a browser does,
 * and it prints four-colour data its own way.
 */
export function jpegProblem(bytes: Uint8Array): string | undefined {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return "the file is not a JPEG";
  let at = 2;
  let components: number | undefined;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return "the JPEG is damaged";
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      at += 2;
      continue;
    }
    const length = be16(bytes, at + 2);
    if (marker === 0xe1 && exifTurns(bytes.subarray(at + 4, at + 2 + length))) {
      return "the JPEG is turned by its own data";
    }
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      components = bytes[at + 9];
      break;
    }
    if (marker === 0xda) break;
    at += 2 + length;
  }
  if (components !== 1 && components !== 3) return "the JPEG is not grey or three-colour";
  return undefined;
}

/** Whether an Exif block asks for the picture to be shown turned or mirrored. */
function exifTurns(block: Uint8Array): boolean {
  const header = String.fromCharCode(...block.subarray(0, 6));
  if (header !== "Exif\0\0") return false;
  const tiff = block.subarray(6);
  const little = tiff[0] === 0x49;
  const u16 = (at: number) =>
    little ? (tiff[at] ?? 0) | ((tiff[at + 1] ?? 0) << 8) : be16(tiff, at);
  const u32 = (at: number) =>
    little ? u16(at) | (u16(at + 2) << 16) : (u16(at) << 16) | u16(at + 2);
  const directory = u32(4);
  const entries = u16(directory);
  for (let index = 0; index < entries; index += 1) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > tiff.length) break;
    if (u16(entry) === 0x0112) return u16(entry + 8) > 1;
  }
  return false;
}

/** Why a PNG cannot go into the PDF as it is, or undefined when it can. */
export function pngProblem(bytes: Uint8Array): string | undefined {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (signature.some((byte, index) => bytes[index] !== byte)) return "the file is not a PNG";
  // The header chunk: width, height, bit depth, colour type, packing, filter, interlace.
  if (bytes[24] === 16) return "the PNG has 16 bits a colour";
  if (bytes[28] !== 0) return "the PNG is interlaced";
  return undefined;
}

interface Prepared {
  readonly bytes: Uint8Array;
  readonly format: "PNG" | "JPEG";
}

export class ImageEmitter {
  private readonly doc: jsPDF;
  private readonly objects: PdfObjects;
  private readonly source: (fileId: string) => SourceImage | undefined;
  private readonly prepared = new Map<string, Prepared | string>();

  constructor(
    doc: jsPDF,
    objects: PdfObjects,
    source: (fileId: string) => SourceImage | undefined,
  ) {
    this.doc = doc;
    this.objects = objects;
    this.source = source;
  }

  private prepare(fileId: string): Prepared | string {
    const known = this.prepared.get(fileId);
    if (known !== undefined) return known;
    const result = ((): Prepared | string => {
      const file = this.source(fileId);
      if (!file) return "the picture has not loaded";
      const format =
        file.mimeType === "image/png" ? "PNG" : file.mimeType === "image/jpeg" ? "JPEG" : undefined;
      if (!format) return `a PDF cannot hold a picture of the kind ${file.mimeType}`;
      const bytes = dataUrlBytes(file.dataURL);
      if (!bytes) return "the picture's data cannot be read";
      const problem = format === "PNG" ? pngProblem(bytes) : jpegProblem(bytes);
      return problem ?? { bytes, format };
    })();
    this.prepared.set(fileId, result);
    return result;
  }

  /** Why an image element cannot be embedded as its file, or undefined when it can. */
  problem(element: SceneElement): string | undefined {
    const image = element as ImageElement;
    if (!image.fileId || image.status === "error") return "the picture is missing";
    if (image.roundness) return "the picture has rounded corners";
    const prepared = this.prepare(image.fileId);
    return typeof prepared === "string" ? prepared : undefined;
  }

  /**
   * Draws an image element onto the current page. Answers false, with nothing drawn, when the
   * PDF writer could not read the file after all.
   */
  draw(element: SceneElement, sheet: SheetInfo): boolean {
    const image = element as ImageElement;
    const prepared = image.fileId ? this.prepare(image.fileId) : "missing";
    if (typeof prepared === "string" || !image.fileId) return false;

    const scale = sheet.paper.width / sheet.rect.width;
    const pageHeight = sheet.paper.height;
    const angle = image.angle ?? 0;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const [flipX, flipY] = image.scale ?? [1, 1];
    const width = image.width * scale * flipX;
    const height = image.height * scale * flipY;
    // The picture is a unit square in its own measure; this lays that square on the page.
    const a = width * cos;
    const b = -width * sin;
    const c = height * sin;
    const d = height * cos;
    const centreX = (image.x + image.width / 2 - sheet.rect.x) * scale;
    const centreY = pageHeight - (image.y + image.height / 2 - sheet.rect.y) * scale;
    const e = centreX - (a + c) / 2;
    const f = centreY - (b + d) / 2;

    const { doc } = this;
    doc.saveGraphicsState();
    const opacity = (image.opacity ?? 100) / 100;
    if (opacity < 1) doc.setGState(new GState({ opacity }));
    this.objects.content(`${num(a)} ${num(b)} ${num(c)} ${num(d)} ${num(e)} ${num(f)} cm`);
    const crop = image.crop;
    if (crop && crop.width > 0 && crop.height > 0) {
      // Only the square shows, and the whole picture is laid so that its cropped part fills it.
      this.objects.content(
        "0 0 1 1 re W n",
        `${num(crop.naturalWidth / crop.width)} 0 0 ${num(crop.naturalHeight / crop.height)} ${num(-crop.x / crop.width)} ${num(-(crop.naturalHeight - crop.y - crop.height) / crop.height)} cm`,
      );
    }
    try {
      // Drawn as the unit square at the page's own corner; the lines above lay it in place.
      // The name makes jsPDF embed the file once and use it again wherever it is drawn.
      doc.addImage(
        prepared.bytes,
        prepared.format,
        0,
        pageHeight - 1,
        1,
        1,
        `triya-${image.fileId}`,
        prepared.format === "JPEG" ? "NONE" : "FAST",
      );
      return true;
    } catch (error) {
      console.error("A picture could not be embedded and is drawn as a picture of itself", error);
      this.prepared.set(image.fileId, "the PDF writer cannot read the picture");
      return false;
    } finally {
      doc.restoreGraphicsState();
    }
  }
}
