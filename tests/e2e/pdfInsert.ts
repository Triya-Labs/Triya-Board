import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { jsPDF } from "jspdf";
import { openMainMenu } from "./canvas.ts";
import { press } from "./fixtures.ts";
import { storedRows } from "./home.ts";

/**
 * Helpers for PDF page insert (IN-1 … IN-7, TTL-4). The PDFs are made here, by the same library
 * the app writes PDFs with, so nothing third-party is committed (CLAUDE.md). Each page carries
 * shapes in plain colours at known places, so a test can tell from the inserted picture which
 * part of which page it shows.
 */

const MM = 72 / 25.4;
/** Paper sizes in points. */
export const PAGE = {
  A4: { width: 210 * MM, height: 297 * MM },
  A1: { width: 594 * MM, height: 841 * MM },
  /** 500 × 300 mm: no named size. */
  ODD: { width: 500 * MM, height: 300 * MM },
} as const;

/** Where the red box is on page 1 of `samplePdf`, in points from the top-left corner. */
export const RED_BOX = { x: 120, y: 160, width: 220, height: 160 } as const;

type Size = { readonly width: number; readonly height: number };

function drawPage(doc: jsPDF, size: Size, pageNumber: number, colour: [number, number, number]) {
  doc.setDrawColor(30, 30, 30);
  doc.setLineWidth(1);
  doc.rect(20, 20, size.width - 40, size.height - 40);
  doc.setFillColor(...colour);
  doc.rect(RED_BOX.x, RED_BOX.y, RED_BOX.width, RED_BOX.height, "F");
  doc.setFontSize(9);
  doc.setTextColor(20, 20, 20);
  doc.text(`Sample page ${pageNumber}, made for Triya Board's tests`, 40, size.height - 40);
  doc.setFontSize(5);
  doc.text("Small text to read: valve V-201 normally closed", 40, size.height - 60);
}

/**
 * A PDF with pages of the given sizes: page 1 has a red box, the others a blue one.
 */
export function samplePdf(pages: readonly Size[]): Buffer {
  const [first, ...rest] = pages;
  if (!first) throw new Error("A PDF has at least one page");
  const orientationOf = (size: Size) => (size.width > size.height ? "landscape" : "portrait");
  const doc = new jsPDF({
    unit: "pt",
    format: [first.width, first.height],
    orientation: orientationOf(first),
  });
  drawPage(doc, first, 1, [220, 30, 30]);
  rest.forEach((size, index) => {
    doc.addPage([size.width, size.height], orientationOf(size));
    drawPage(doc, size, index + 2, [30, 60, 220]);
  });
  return Buffer.from(doc.output("arraybuffer"));
}

/** A PDF that opens only with a password. */
export function passwordPdf(): Buffer {
  const doc = new jsPDF({
    encryption: { userPassword: "secret", ownerPassword: "owner", userPermissions: ["print"] },
  });
  doc.text("Locked", 40, 40);
  return Buffer.from(doc.output("arraybuffer"));
}

/** A file named like a PDF that is not one any more: its body is cut off and scrambled. */
export function damagedPdf(): Buffer {
  const good = samplePdf([PAGE.A4]);
  const head = good.subarray(0, 40);
  return Buffer.concat([head, Buffer.from("\n garbage that ends nowhere 0 obj << /Type /Pa")]);
}

export const insertDialog = (page: Page): Locator => page.getByTestId("insert-pdf-dialog");

/** Opens "Insert PDF pages…" from the canvas menu. */
export async function openInsertDialog(page: Page): Promise<Locator> {
  await openMainMenu(page);
  await press(page, page.getByTestId("menu-insert-pdf"));
  const dialog = insertDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The toolbar's More tools menu (D-115). */
export const moreToolsMenu = (page: Page): Locator =>
  page.locator(".App-toolbar__extra-tools-dropdown");

/** Opens the toolbar's More tools menu. */
export async function openMoreTools(page: Page): Promise<Locator> {
  await press(page, page.locator(".App-toolbar__extra-tools-trigger"));
  const menu = moreToolsMenu(page);
  await expect(menu).toBeVisible();
  return menu;
}

/** Opens "Insert PDF pages…" from the toolbar's More tools menu (D-115). */
export async function openInsertDialogFromToolbar(page: Page): Promise<Locator> {
  const menu = await openMoreTools(page);
  await press(page, menu.getByTestId("more-tools-insert-pdf"));
  const dialog = insertDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Chooses a PDF in the open dialog, as the file picker would. */
export async function choosePdf(page: Page, bytes: Buffer, name = "sample.pdf"): Promise<void> {
  await page
    .getByTestId("insert-file")
    .setInputFiles({ name, mimeType: "application/pdf", buffer: bytes });
}

/** Chooses a PDF and waits until its pages are listed. */
export async function openPdfInDialog(page: Page, bytes: Buffer, pageCount: number): Promise<void> {
  await choosePdf(page, bytes);
  await expect(page.getByTestId("insert-pages").locator("li")).toHaveCount(pageCount);
}

export type InsertModeName = "reference" | "background";

export async function chooseMode(page: Page, mode: InsertModeName): Promise<void> {
  const button = page.getByTestId(`insert-mode-${mode}`);
  await press(page, button);
  // A radio group (UI-14).
  await expect(button).toHaveAttribute("aria-checked", "true");
}

/** Chooses these pages, by number, in the open dialog. */
export async function choosePages(page: Page, pageNumbers: readonly number[]): Promise<void> {
  for (const pageNumber of pageNumbers) {
    const tile = page.getByTestId(`insert-page-${pageNumber}`);
    if ((await tile.getAttribute("aria-pressed")) !== "true") await press(page, tile);
    await expect(tile).toHaveAttribute("aria-pressed", "true");
  }
}

/** Presses Insert and waits until the dialog has closed. */
export async function confirmInsert(page: Page): Promise<void> {
  await press(page, page.getByTestId("insert-confirm"));
  await expect(insertDialog(page)).toHaveCount(0, { timeout: 30_000 });
}

/** Everything in one: opens the dialog, the PDF, chooses pages and mode, and inserts. */
export async function insertFromPdf(
  page: Page,
  bytes: Buffer,
  options: { pageCount: number; pages: readonly number[]; mode: InsertModeName },
): Promise<void> {
  await openInsertDialog(page);
  await openPdfInDialog(page, bytes, options.pageCount);
  await chooseMode(page, options.mode);
  await choosePages(page, options.pages);
  await confirmInsert(page);
}

export interface CanvasImage {
  readonly id: string;
  readonly fileId: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly locked: boolean;
  readonly frameId: string | null;
  readonly kind: string | undefined;
  readonly sheetId: string | undefined;
}

/** The image elements on the canvas, in drawing order. */
export async function imagesOnCanvas(page: Page): Promise<CanvasImage[]> {
  return page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    return canvas
      .getElements()
      .filter((element) => element.type === "image")
      .map((element) => {
        const triya = element.customData?.triya as { kind?: string; sheetId?: string } | undefined;
        return {
          id: element.id,
          fileId: String((element as unknown as { fileId: string }).fileId),
          x: element.x,
          y: element.y,
          width: element.width,
          height: element.height,
          locked: element.locked,
          frameId: element.frameId,
          kind: triya?.kind,
          sheetId: triya?.sheetId,
        };
      });
  });
}

/** The size in pixels of a picture the canvas holds, and how much of it is red, green, blue. */
export async function pictureFacts(
  page: Page,
  fileId: string,
): Promise<{ width: number; height: number; mimeType: string; red: number; white: number }> {
  return page.evaluate(async (id) => {
    const canvas = window.__triyaCanvas;
    const file = canvas?.getFiles()[id];
    if (!file?.dataURL) throw new Error(`The canvas has no picture ${id}`);
    const image = new Image();
    image.src = file.dataURL;
    await image.decode();
    const sample = document.createElement("canvas");
    // A small copy is enough to tell colours apart.
    sample.width = 64;
    sample.height = Math.max(1, Math.round((64 * image.naturalHeight) / image.naturalWidth));
    const context = sample.getContext("2d");
    if (!context) throw new Error("No 2D context");
    context.drawImage(image, 0, 0, sample.width, sample.height);
    const { data } = context.getImageData(0, 0, sample.width, sample.height);
    let red = 0;
    let white = 0;
    const pixels = data.length / 4;
    for (let at = 0; at < data.length; at += 4) {
      const [r, g, b] = [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0];
      if (r > 180 && g < 90 && b < 90) red += 1;
      if (r > 235 && g > 235 && b > 235) white += 1;
    }
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      mimeType: file.mimeType,
      red: red / pixels,
      white: white / pixels,
    };
  }, fileId);
}

/** How many binaries the app's database holds. */
export async function storedBlobCount(page: Page): Promise<number> {
  return (await storedRows(page, "blobs")).length;
}

export interface StampPart {
  readonly id: string;
  readonly part: string;
  readonly sheetId: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly locked: boolean;
  readonly text?: string;
}

/** The parts of every stamp on the canvas (TTL-4). */
export async function stampParts(page: Page): Promise<StampPart[]> {
  return page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    const parts: StampPart[] = [];
    for (const element of canvas.getElements()) {
      const triya = element.customData?.triya as
        | { kind?: string; part?: string; sheetId?: string }
        | undefined;
      if (triya?.kind !== "stamp") continue;
      const text = (element as unknown as { text?: unknown }).text;
      parts.push({
        id: element.id,
        part: String(triya.part),
        sheetId: String(triya.sheetId),
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
        locked: element.locked,
        ...(typeof text === "string" ? { text } : {}),
      });
    }
    return parts;
  });
}

/** The stamp's text by part name, for one sheet. */
export async function stampTexts(page: Page, sheetId: string): Promise<Record<string, string>> {
  const parts = await stampParts(page);
  return Object.fromEntries(
    parts
      .filter((part) => part.sheetId === sheetId && part.text !== undefined)
      .map((part) => [part.part, part.text ?? ""]),
  );
}

/** The outline of one sheet's stamp. */
export async function stampFrame(page: Page, sheetId: string): Promise<StampPart> {
  const frame = (await stampParts(page)).find(
    (part) => part.sheetId === sheetId && part.part === "frame",
  );
  if (!frame) throw new Error(`Sheet ${sheetId} has no stamp`);
  return frame;
}
