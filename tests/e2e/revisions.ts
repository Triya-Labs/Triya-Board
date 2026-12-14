import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { andWaitForSave, boardPath, chooseFromPdfMenu, drawShape } from "./canvas.ts";
import { closeDock } from "./dock.ts";
import { press } from "./fixtures.ts";
import { storedRows } from "./home.ts";
import type { SheetOnCanvas } from "./sheets.ts";
import { placeSheet } from "./sheets.ts";

/**
 * Helpers for revisions and PDFs (REV-1 … REV-10, OUT-2, OUT-3). Triya Board's own controls are
 * tapped or clicked through `press()`. PDFs are read back with pdf.js: the stored one out of the
 * app's own database, an exported one from the browser's download.
 */

export interface StoredRevision {
  readonly id: string;
  readonly boardId: string;
  readonly seq: number;
  readonly label: string;
  readonly date: string;
  readonly description: string;
  readonly sceneBlob: string;
  readonly pdfBlob: string;
  readonly fileIds: readonly string[];
  readonly pdfEngine: string;
  readonly pdfFileName: string;
  readonly trashedAt: number | null;
}

/** Waits until the revision tools are loaded and the board's revisions have been read. */
export async function waitForRevisions(page: Page): Promise<void> {
  await expect(page.getByTestId("pdf-menu")).toBeEnabled();
  await expect(page.getByTestId("revisions-ready")).toBeAttached();
}

/** Opens the revision list, the dock's Revisions tab, from the PDF menu. */
export async function openRevisionList(page: Page): Promise<Locator> {
  await waitForRevisions(page);
  const panel = page.getByTestId("revision-panel");
  if (!(await panel.isVisible())) await chooseFromPdfMenu(page, "revisions");
  await expect(panel).toBeVisible();
  return panel;
}

/** Closes the dock the revision list is in. */
export async function closeRevisionList(page: Page): Promise<void> {
  await closeDock(page);
  await expect(page.getByTestId("revision-panel")).toHaveCount(0);
}

/** The open board's revisions as stored, withdrawn ones included, in issue order. */
export async function storedRevisions(page: Page, boardId?: string): Promise<StoredRevision[]> {
  const id = boardId ?? boardPath(page).replace("/b/", "");
  const rows = (await storedRows(page, "revisions")) as unknown as StoredRevision[];
  return rows.filter((row) => row.boardId === id).sort((a, b) => a.seq - b.seq);
}

/** The labels in the open revision list, latest first, as the user reads them. */
export async function listedLabels(page: Page): Promise<string[]> {
  return page
    .getByTestId("revision-item")
    .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.label ?? ""));
}

/** A row of the open revision list, by its label. */
export function revisionRow(page: Page, label: string): Locator {
  return page.locator(`[data-testid="revision-item"][data-label="${label}"]`);
}

/** Opens the "…" menu of a revision in the open list (UI-16). */
export async function openRevisionActions(page: Page, label: string): Promise<Locator> {
  await press(page, revisionRow(page, label).getByTestId("revision-actions"));
  const menu = page.getByTestId("revision-menu");
  await expect(menu).toBeVisible();
  return menu;
}

/**
 * Runs one action of a revision in the open list. "open" and "export" (Download issued PDF) are
 * buttons on the row (UI-16); the others are in its "…" menu.
 */
export async function revisionAction(page: Page, label: string, action: string): Promise<void> {
  const row = revisionRow(page, label);
  if (action === "open" || action === "export") {
    await press(page, row.getByTestId(action === "open" ? "revision-open" : "revision-download"));
    return;
  }
  const menu = await openRevisionActions(page, label);
  await press(page, menu.getByTestId(`menu-revision-${action}`));
  await expect(menu).toHaveCount(0);
}

export const issueDialog = (page: Page): Locator => page.getByTestId("issue-dialog");
export const previewDialog = (page: Page): Locator => page.getByTestId("preview-dialog");

/** Starts "Issue revision" from the revision list. What comes up depends on the board. */
export async function startIssue(page: Page): Promise<void> {
  await openRevisionList(page);
  await press(page, page.getByTestId("revision-issue"));
}

export interface IssueInput {
  /** Typed over the suggested label. Left out, the suggestion is taken. */
  readonly label?: string;
  readonly description?: string;
  readonly date?: string;
}

/** Fills in the issue dialog, which must be open, and asks for the preview. */
export async function fillIssueDetails(page: Page, input: IssueInput = {}): Promise<void> {
  await expect(issueDialog(page)).toBeVisible();
  if (input.label !== undefined) await page.getByTestId("issue-label").fill(input.label);
  if (input.date !== undefined) await page.getByTestId("issue-date").fill(input.date);
  if (input.description !== undefined) {
    await page.getByTestId("issue-description").fill(input.description);
  }
  await press(page, page.getByTestId("issue-preview"));
}

/** Waits until the preview shows every page of the generated PDF. Returns the page count. */
export async function previewShown(page: Page): Promise<number> {
  const preview = page.getByTestId("pdf-preview");
  // Making the PDF and drawing its pages takes a few seconds for large paper.
  await expect(previewDialog(page)).toBeVisible({ timeout: 30_000 });
  await expect(preview).toHaveAttribute("data-page-count", /^\d+$/, { timeout: 30_000 });
  const count = Number(await preview.getAttribute("data-page-count"));
  await expect(preview).toHaveAttribute("data-drawn", String(count), { timeout: 30_000 });
  return count;
}

/**
 * Issues a revision from start to finish: the details, the preview, the confirmation. Returns
 * the stored revision.
 */
export async function issueRevision(page: Page, input: IssueInput = {}): Promise<StoredRevision> {
  const before = (await storedRevisions(page)).length;
  await startIssue(page);
  await fillIssueDetails(page, input);
  await previewShown(page);
  await press(page, page.getByTestId("preview-confirm"));
  await expect(previewDialog(page)).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(async () => (await storedRevisions(page)).length).toBe(before + 1);
  const issued = (await storedRevisions(page)).at(-1);
  if (!issued) throw new Error("The revision was not stored");
  await expect(revisionRow(page, issued.label)).toBeVisible();
  return issued;
}

/** The bytes of a stored binary (an image, a frozen board or a PDF), by its key. */
export async function storedBlob(page: Page, hash: string): Promise<Buffer> {
  const encoded = await page.evaluate(async (key) => {
    const open = indexedDB.open("triya-g1");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const request = db.transaction("blobs").objectStore("blobs").get(key);
      const row = await new Promise<{ bytes: ArrayBuffer } | undefined>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (!row) return null;
      const bytes = new Uint8Array(row.bytes);
      let binary = "";
      const step = 0x8000;
      for (let at = 0; at < bytes.length; at += step) {
        binary += String.fromCharCode(...bytes.subarray(at, at + step));
      }
      return btoa(binary);
    } finally {
      db.close();
    }
  }, hash);
  if (encoded === null) throw new Error(`No stored binary with the key ${hash}`);
  return Buffer.from(encoded, "base64");
}

export interface ReadPdf {
  readonly pageCount: number;
  /** Each page's size in points. */
  readonly pageSizes: readonly { readonly width: number; readonly height: number }[];
  /** The real text on each page. */
  readonly pageTexts: readonly string[];
  /** The document properties (OUT-3). */
  readonly info: Readonly<Record<string, unknown>>;
}

/** Opens a PDF with pdf.js and reads what the specs look at. */
export async function readPdf(bytes: Buffer): Promise<ReadPdf> {
  const task = getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    useSystemFonts: false,
    verbosity: 0,
  });
  const document = await task.promise;
  try {
    const pageSizes: { width: number; height: number }[] = [];
    const pageTexts: string[] = [];
    for (let number = 1; number <= document.numPages; number += 1) {
      const page = await document.getPage(number);
      const { width, height } = page.getViewport({ scale: 1 });
      pageSizes.push({ width, height });
      const content = await page.getTextContent();
      pageTexts.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    const { info } = await document.getMetadata();
    return {
      pageCount: document.numPages,
      pageSizes,
      pageTexts,
      info: info as Record<string, unknown>,
    };
  } finally {
    await task.destroy();
  }
}

export interface Downloaded {
  /** The file name the app asked the browser to save under (OUT-3). */
  readonly fileName: string;
  readonly bytes: Buffer;
}

declare global {
  interface Window {
    __triyaSavedAs?: string[];
  }
}

/**
 * Runs `action`, which must hand out a file, and returns the file.
 *
 * The name is read where the app gives it to the browser, on the link it presses. What a browser
 * then calls the file on disk is its own affair: WebKit, for one, writes spaces as underscores.
 */
export async function downloadFrom(page: Page, action: () => Promise<void>): Promise<Downloaded> {
  await page.evaluate(() => {
    if (window.__triyaSavedAs) return;
    const names: string[] = [];
    window.__triyaSavedAs = names;
    document.addEventListener(
      "click",
      (event) => {
        const link = event.target;
        if (link instanceof HTMLAnchorElement && link.hasAttribute("download")) {
          names.push(link.download);
        }
      },
      true,
    );
  });
  const before = await page.evaluate(() => window.__triyaSavedAs?.length ?? 0);
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 45_000 }),
    action(),
  ]);
  const path = await download.path();
  const names = await page.evaluate(() => window.__triyaSavedAs ?? []);
  expect(names.length, "one file was handed out").toBe(before + 1);
  return { fileName: names.at(-1) ?? "", bytes: await readFile(path) };
}

/**
 * "Download draft PDF" from the revision list: the board as it stands. A draft is shown in its
 * preview first and handed out from there (UI-15); with nothing changed since the latest
 * revision the button is "Download issued PDF" and hands out the stored PDF at once.
 */
export async function exportCurrentPdf(page: Page): Promise<Downloaded> {
  await openRevisionList(page);
  const button = page.getByTestId("revision-export");
  await expect(button).toBeEnabled();
  const issued = (await button.textContent())?.includes("issued") ?? false;
  return downloadFrom(page, async () => {
    await press(page, button);
    if (!issued) await downloadFromDraftPreview(page);
  });
}

/** Waits for the draft preview to show the PDF, then presses its Download (UI-15). */
export async function downloadFromDraftPreview(page: Page): Promise<void> {
  const preview = page.getByTestId("draft-preview-dialog");
  await expect(preview).toBeVisible({ timeout: 30_000 });
  await expect(preview.getByTestId("pdf-preview")).toHaveAttribute("data-page-count", /^\d+$/, {
    timeout: 30_000,
  });
  await press(page, preview.getByTestId("draft-preview-download"));
  await expect(preview).toHaveCount(0);
}

/** The dialog of "Export PDF" on a board without sheets (OUT-4). */
export const casualExportDialog = (page: Page): Locator => page.getByTestId("casual-export-dialog");

/** "Export PDF" from the canvas menu. On a board without sheets it asks what to export. */
export async function chooseExportPdf(page: Page): Promise<void> {
  await press(page, page.getByTestId("main-menu-trigger"));
  await press(page, page.getByTestId("menu-export-pdf"));
}

export interface PlacedText {
  readonly text: string;
  /** Where the text starts on its page, in points from the page's left and bottom edges. */
  readonly x: number;
  readonly y: number;
  /** How wide the text is on the page, in points. */
  readonly width: number;
  /** The font size it is set in, in points. */
  readonly size: number;
}

/** The real text on one page of a PDF, piece by piece, with where each piece is. */
export async function textOnPage(bytes: Buffer, pageNumber = 1): Promise<PlacedText[]> {
  const task = getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    useSystemFonts: false,
    verbosity: 0,
  });
  const document = await task.promise;
  try {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const placed: PlacedText[] = [];
    for (const item of content.items) {
      if (!("str" in item) || item.str.trim() === "") continue;
      const [a = 0, b = 0, , , x = 0, y = 0] = item.transform as number[];
      placed.push({ text: item.str, x, y, width: item.width, size: Math.hypot(a, b) });
    }
    return placed;
  } finally {
    await task.destroy();
  }
}

/**
 * How often each kind of drawing operation occurs on a page of a PDF, by pdf.js's names:
 * `constructPath` for vector shapes, `showText` for text, `paintImageXObject` for pictures.
 */
export async function pageOperations(
  bytes: Buffer,
  pageNumber = 1,
): Promise<Readonly<Record<string, number>>> {
  const task = getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    useSystemFonts: false,
    verbosity: 0,
  });
  const document = await task.promise;
  try {
    const page = await document.getPage(pageNumber);
    const { fnArray } = await page.getOperatorList();
    const names = new Map(Object.entries(OPS).map(([name, code]) => [code, name]));
    const counts: Record<string, number> = {};
    for (const code of fnArray) {
      const name = names.get(code) ?? String(code);
      counts[name] = (counts[name] ?? 0) + 1;
    }
    return counts;
  } finally {
    await task.destroy();
  }
}

/** The draft state (REV-9): the document island's status while it says "Draft · since Rev X". */
export const draftBanner = (page: Page): Locator =>
  page.locator('[data-testid="save-status"][data-draft]');

export interface PagePixels {
  readonly width: number;
  readonly height: number;
  /** The share of the page's pixels that are near white. */
  readonly whiteShare: number;
  /** The share of the page's pixels that are dark ink. */
  readonly darkShare: number;
  /** The lightness, 0 to 255, at each asked place. */
  readonly probes: readonly number[];
  /** For each asked box, whether there is dark ink anywhere inside it. */
  readonly inkIn: readonly boolean[];
}

/** A box on the page, as fractions of its width and height. */
export interface PageBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/**
 * Looks at a page of the issue preview, which is the generated PDF drawn by pdf.js. Places are
 * fractions of the page's width and height.
 */
export async function previewPagePixels(
  page: Page,
  pageNumber: number,
  probes: readonly { readonly x: number; readonly y: number }[] = [],
  boxes: readonly PageBox[] = [],
): Promise<PagePixels> {
  const canvas = page.getByTestId("preview-canvas").nth(pageNumber - 1);
  await expect(canvas).toHaveAttribute("data-drawn", "true");
  return canvas.evaluate(
    (element, asked) => {
      const drawn = element as HTMLCanvasElement;
      const context = drawn.getContext("2d");
      if (!context) throw new Error("The preview page has no drawing context");
      const { width, height } = drawn;
      const { data } = context.getImageData(0, 0, width, height);
      const lightness = (x: number, y: number) => {
        const at = (Math.min(height - 1, y) * width + Math.min(width - 1, x)) * 4;
        return ((data[at] ?? 0) + (data[at + 1] ?? 0) + (data[at + 2] ?? 0)) / 3;
      };
      let white = 0;
      let dark = 0;
      for (let at = 0; at < data.length; at += 4) {
        const light = ((data[at] ?? 0) + (data[at + 1] ?? 0) + (data[at + 2] ?? 0)) / 3;
        if (light >= 245) white += 1;
        else if (light <= 110) dark += 1;
      }
      const inkIn = asked.boxes.map((box) => {
        for (let y = Math.floor(box.y0 * height); y < Math.ceil(box.y1 * height); y += 1) {
          for (let x = Math.floor(box.x0 * width); x < Math.ceil(box.x1 * width); x += 1) {
            if (lightness(x, y) <= 140) return true;
          }
        }
        return false;
      });
      return {
        width,
        height,
        whiteShare: white / (width * height),
        darkShare: dark / (width * height),
        probes: asked.probes.map((probe) =>
          lightness(Math.floor(probe.x * width), Math.floor(probe.y * height)),
        ),
        inkIn,
      };
    },
    { probes, boxes },
  );
}

/**
 * A board to issue: a rectangle on an A4 landscape sheet, stored. Returns the sheet.
 */
export async function boardWithSheet(page: Page): Promise<SheetOnCanvas> {
  let sheet: SheetOnCanvas | undefined;
  await andWaitForSave(page, async () => {
    // The sheet is placed around the middle of the view, where this rectangle is.
    await drawShape(page, "rectangle", { x: 0.5, y: 0.45 }, { x: 0.6, y: 0.55 });
    sheet = await placeSheet(page, { size: "A4", orientation: "landscape" });
  });
  if (!sheet) throw new Error("The sheet was not placed");
  await waitForRevisions(page);
  return sheet;
}

/**
 * Changes the drawing, so that the board differs from its latest revision: one more ellipse on
 * the sheet, stored. Each call draws at another place.
 */
export async function changeDrawing(page: Page, step = 0): Promise<void> {
  await closeRevisionList(page);
  const x = 0.62 + (step % 3) * 0.03;
  const y = 0.3 + (step % 2) * 0.03;
  await andWaitForSave(page, () =>
    drawShape(page, "ellipse", { x, y }, { x: x + 0.06, y: y + 0.06 }),
  );
}
