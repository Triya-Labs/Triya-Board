import { convertToExcalidrawElements, FONT_FAMILY } from "../../src/excalidraw/fixtureTools.ts";

/**
 * The part of the corpus generator that runs in a browser (see makeCorpus.ts): Excalidraw's own
 * conversion lays the shapes out and measures their text, once the fonts for that text are
 * there. Not part of the app.
 */

interface TextNeed {
  readonly fontFamily: number;
  readonly text: string;
}

export async function layOut(skeletons: unknown[], texts: readonly TextNeed[]): Promise<unknown[]> {
  const names = new Map<number, string>(
    Object.entries(FONT_FAMILY).map(([name, id]) => [id as number, name]),
  );
  for (const { fontFamily, text } of texts) {
    const name = names.get(fontFamily);
    if (name) await document.fonts.load(`20px "${name}"`, text);
    // The font Excalidraw falls back to for Chinese, where the family has it as a fallback.
    await document.fonts.load('20px "Xiaolai"', text);
  }
  type Skeletons = Parameters<typeof convertToExcalidrawElements>[0];
  return convertToExcalidrawElements(skeletons as Skeletons, { regenerateIds: false });
}

/** A photograph-like picture, drawn here: smooth colour, which is what JPEG is for. */
export function drawPhoto(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 400;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  const sky = context.createLinearGradient(0, 0, 0, 400);
  sky.addColorStop(0, "#4dabf7");
  sky.addColorStop(0.6, "#d0ebff");
  sky.addColorStop(1, "#8ce99a");
  context.fillStyle = sky;
  context.fillRect(0, 0, 640, 400);
  const sun = context.createRadialGradient(500, 90, 5, 500, 90, 80);
  sun.addColorStop(0, "#fff3bf");
  sun.addColorStop(1, "rgba(255, 212, 59, 0)");
  context.fillStyle = sun;
  context.fillRect(380, 0, 260, 200);
  context.fillStyle = "#495057";
  context.fillRect(90, 180, 150, 160);
  context.fillStyle = "#868e96";
  context.fillRect(260, 120, 90, 220);
  context.fillStyle = "#e03131";
  context.beginPath();
  context.arc(440, 290, 46, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#1e1e1e";
  context.lineWidth = 6;
  context.beginPath();
  context.moveTo(40, 340);
  context.lineTo(600, 340);
  context.stroke();
  return canvas.toDataURL("image/jpeg", 0.85);
}

/**
 * A page of a PDF as the insert dialog makes it a picture: opened with the app's pdf.js reader
 * and drawn by the app's own insert code, at the sharpness its policy gives an A4 page (IN-5).
 */
export async function drawPdfPage(base64: string): Promise<string> {
  const { openPdf } = await import("../../src/pdf/reader.ts");
  const { drawPagePicture } = await import("../../src/pdf-insert/pagePicture.ts");
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  const pdf = await openPdf(bytes.buffer, { foreign: true });
  try {
    const page = await pdf.pageSize(1);
    const picture = await drawPagePicture(pdf, { pageNumber: 1, page });
    return picture.file.dataURL;
  } finally {
    await pdf.close();
  }
}
