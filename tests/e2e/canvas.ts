import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import type { CanvasApi } from "../../src/excalidraw/canvasApi.ts";
import { press } from "./fixtures.ts";

declare global {
  interface Window {
    __triyaCanvas?: CanvasApi;
  }
}

export type ToolName =
  | "selection"
  | "rectangle"
  | "diamond"
  | "ellipse"
  | "arrow"
  | "line"
  | "freedraw"
  | "text"
  | "image"
  | "eraser";

/** The canvas that receives pointer input. */
export function interactiveCanvas(page: Page): Locator {
  return page.locator("canvas.excalidraw__canvas.interactive");
}

/**
 * Waits until the canvas is on screen and accepts input. On a first launch that is before
 * storage has been opened: the board is not stored yet. Most tests want `waitForCanvas`.
 */
export async function waitForCanvasOnScreen(page: Page): Promise<void> {
  await expect(interactiveCanvas(page)).toBeVisible();
  await page.waitForFunction(() => window.__triyaCanvas !== undefined);
}

/**
 * Waits until the canvas shows its board and accepts input, the board is open in storage (it is
 * saved as it is drawn on, and the home screen lists it), the sheet and revision tools are
 * loaded, and the board's title strip data is read.
 */
export async function waitForCanvas(page: Page): Promise<void> {
  await waitForCanvasOnScreen(page);
  await expect(page.getByTestId("editor")).toHaveAttribute("data-role", /^(editor|viewer)$/);
  // The sheet and revision tools are fetched after the canvas has painted (PERF-1). The board is
  // only all there, canvas menu included, when they have arrived: the PDF menu waits for both.
  await expect(page.getByTestId("pdf-menu")).toBeEnabled();
  // And the board's title strip data is read a moment after that (TTL-2). From then on a new
  // sheet gets its strip in the same step, and the author is asked for at once (TTL-3).
  await expect(page.getByTestId("strip-ready")).toBeAttached();
}

/**
 * Opens the app and waits until the canvas accepts input. On a first launch (a fresh browser
 * context) `/` leads straight to a blank board (HOME-3); to open an existing board, pass its
 * `/b/<id>` path.
 */
export async function openEditor(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  await waitForCanvas(page);
}

/** The path of the board the page is showing, `/b/<id>`. */
export function boardPath(page: Page): string {
  const { pathname } = new URL(page.url());
  if (!/^\/b\/[\w-]+$/.test(pathname)) throw new Error(`Not on a board: ${pathname}`);
  return pathname;
}

/** How many times the draft has been written since the board was opened. */
async function saveCount(page: Page): Promise<number> {
  const value = await page.getByTestId("save-status").getAttribute("data-save-count");
  return Number(value ?? "0");
}

/**
 * Whether the board's stored draft holds exactly the elements the canvas shows now, each at the
 * version the canvas has. Read from the app's own database, inside the page.
 */
async function drawingIsStored(page: Page): Promise<boolean> {
  const boardId = boardPath(page).replace("/b/", "");
  return page.evaluate(async (id) => {
    type Versioned = { id: string; version?: number; isDeleted?: boolean };
    const listed = (elements: readonly Versioned[]) =>
      elements
        .filter((element) => !element.isDeleted)
        .map((element) => `${element.id}@${element.version}`)
        .join(" ");
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    const drawn = listed(canvas.getElements());
    const open = indexedDB.open("triya-g1");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const request = db.transaction("drafts").objectStore("drafts").get(id);
      const draft = await new Promise<{ elements?: Versioned[] } | undefined>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return listed(draft?.elements ?? []) === drawn;
    } finally {
      db.close();
    }
  }, boardId);
}

/**
 * Runs `action`, which must change the drawing, and waits until that change is in storage: the
 * autosave has written at least once more, the stored draft holds what the canvas now shows,
 * and the autosave reports "Saved".
 *
 * The count alone is not enough. An action of several steps can have its first step saved while
 * the last is still waiting out the autosave's delay, and a reload at that moment loses it.
 */
export async function andWaitForSave(page: Page, action: () => Promise<void>): Promise<void> {
  const before = await saveCount(page);
  await action();
  await expect
    .poll(() => saveCount(page), { message: "the draft is saved" })
    .toBeGreaterThan(before);
  await expect
    .poll(() => drawingIsStored(page), { message: "the stored draft holds what the canvas shows" })
    .toBe(true);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-state", "saved");
}

/** A property of every element on the canvas, in z-order. */
export async function elementValues(page: Page, property: string): Promise<unknown[]> {
  return page.evaluate((key) => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    return canvas
      .getElements()
      .map((element) => (element as unknown as Record<string, unknown>)[key]);
  }, property);
}

export async function selectTool(page: Page, tool: ToolName): Promise<void> {
  await press(page, page.locator(`label:has([data-testid="toolbar-${tool}"])`));
}

/**
 * Drags the pointer from one place on the screen to another, in steps, as a hand does.
 *
 * Excalidraw takes pointer moves once per screen frame, and of the moves that reach it within
 * one frame it uses the first. Playwright can send all of a drag's moves within one frame of a
 * busy browser; when that frame is drawn just before the pointer is let go, the drag ends one
 * step after its start. A hand is still moving in the frame in which it lets go. So the last
 * move is sent in a frame of its own, and the pointer is let go on that.
 */
export async function dragPointer(
  page: Page,
  start: { x: number; y: number },
  end: { x: number; y: number },
  steps = 4,
): Promise<void> {
  const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const near = { x: mid.x + (end.x - mid.x) * 0.9, y: mid.y + (end.y - mid.y) * 0.9 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(mid.x, mid.y, { steps });
  await page.mouse.move(near.x, near.y, { steps });
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
}

/**
 * Drags on the real canvas with pointer events, from one point to another. Coordinates are
 * fractions of the canvas size, so the same test works on every viewport.
 */
export async function dragOnCanvas(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  const box = await interactiveCanvas(page).boundingBox();
  if (!box) throw new Error("The canvas is not visible");
  const at = (p: { x: number; y: number }) => ({
    x: box.x + box.width * p.x,
    y: box.y + box.height * p.y,
  });
  await dragPointer(page, at(from), at(to));
}

/**
 * Draws a shape with the given tool by dragging across part of the canvas.
 *
 * Keep to the right half (x ≥ 0.5) and away from the top and bottom edges: on a portrait iPad
 * Excalidraw's properties panel covers the left quarter of the canvas while a tool is active.
 */
export async function drawShape(
  page: Page,
  tool: ToolName,
  from = { x: 0.5, y: 0.4 },
  to = { x: 0.7, y: 0.6 },
): Promise<void> {
  await selectTool(page, tool);
  await dragOnCanvas(page, from, to);
}

/** Selects nothing, through the canvas API, so that a style change applies to new shapes only. */
export async function selectNothing(page: Page): Promise<void> {
  await page.evaluate(() => window.__triyaCanvas?.selectElements([]));
  await expect
    .poll(() => page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds().length))
    .toBe(0);
}

/** The types of the elements on the canvas, in z-order. */
export async function elementTypes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    return canvas.getElements().map((element) => element.type);
  });
}

/** Opens the canvas menu (the hamburger in the top-left corner). */
export async function openMainMenu(page: Page): Promise<void> {
  await press(page, page.getByTestId("main-menu-trigger"));
  await expect(page.getByTestId("dropdown-menu").first()).toBeVisible();
}

/** The drawing style the view group shows as chosen: "Clean" or "Hand-drawn" (CAN-2, UI-6). */
export const styleShown = (page: Page): Locator =>
  page.getByTestId("style-toggle").locator('[role="radio"][aria-checked="true"]');

/** Chooses a drawing style in the view group: one press (CAN-2, UI-6). */
export async function chooseStyle(page: Page, style: "clean" | "hand-drawn"): Promise<void> {
  await press(page, page.getByTestId("style-toggle").locator(`[data-value="${style}"]`));
  await expect(page.getByTestId("view-group")).toHaveAttribute("data-style", style);
}

/** Chooses an entry of the canvas menu by its id: `menu-<id>` (UI-8). */
export async function chooseFromMainMenu(page: Page, id: string): Promise<void> {
  await openMainMenu(page);
  await press(page, page.getByTestId(`menu-${id}`));
}

/** Chooses an entry of the PDF menu at the top right (UI-6). */
export async function chooseFromPdfMenu(
  page: Page,
  item: "download" | "issue" | "insert-pdf" | "empty-trash" | "sheets" | "revisions",
): Promise<void> {
  await press(page, page.getByTestId("pdf-menu"));
  await press(page, page.getByTestId(`menu-pdf-${item}`));
}

/**
 * Presses the Quick sketch shortcut on a board and waits until the new, blank board is on the
 * canvas (HOME-2).
 */
export async function quickSketchByShortcut(page: Page): Promise<void> {
  const before = page.url();
  await page.keyboard.press("Alt+KeyN");
  await expect(page).not.toHaveURL(before);
  await waitForCanvas(page);
}

// Made for this repository: the app's own icons.
export const SAMPLE_IMAGE = new URL("../../public/icons/icon-192.png", import.meta.url);
export const OTHER_IMAGE = new URL("../../public/icons/apple-touch-icon.png", import.meta.url);

/** Pastes a picture into the canvas, the way a browser delivers one from the clipboard. */
export async function pasteImage(page: Page, image: URL = SAMPLE_IMAGE): Promise<void> {
  // Excalidraw pastes at the pointer, and only while the canvas has the focus.
  const box = await interactiveCanvas(page).boundingBox();
  if (!box) throw new Error("The canvas is not visible");
  await selectTool(page, "selection");
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);

  await page.evaluate(
    (data) => {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(
        new File([new Uint8Array(data)], "pasted.png", { type: "image/png" }),
      );
      document.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
      );
    },
    [...readFileSync(image)],
  );
}

/** Writes a line of text on the canvas with the text tool, at a place given as fractions. */
export async function typeText(page: Page, text: string, at = { x: 0.55, y: 0.6 }): Promise<void> {
  await selectTool(page, "text");
  const box = await interactiveCanvas(page).boundingBox();
  if (!box) throw new Error("The canvas is not visible");
  await page.mouse.click(box.x + box.width * at.x, box.y + box.height * at.y);
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
}

/** A file as a test hands it to the browser. */
export interface TestFile {
  readonly name: string;
  readonly mimeType: string;
  readonly bytes: Buffer;
}

/**
 * Drops files on an element, the way a browser delivers a drag from a file manager: `dragover`
 * and then `drop`, at the element's centre, with the files in the event's data transfer.
 */
export async function dropFiles(
  page: Page,
  target: Locator,
  files: readonly TestFile[],
): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error("The drop target is not visible");
  const dataTransfer = await page.evaluateHandle(
    (list) => {
      const transfer = new DataTransfer();
      for (const file of list) {
        transfer.items.add(
          new File([new Uint8Array(file.bytes)], file.name, { type: file.mimeType }),
        );
      }
      return transfer;
    },
    files.map((file) => ({ name: file.name, mimeType: file.mimeType, bytes: [...file.bytes] })),
  );
  const at = {
    dataTransfer,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
    bubbles: true,
    cancelable: true,
  };
  await target.dispatchEvent("dragover", at);
  await target.dispatchEvent("drop", at);
  await dataTransfer.dispose();
}

/** Pastes text into the canvas, the way a browser delivers it from the clipboard. */
export async function pasteText(page: Page, text: string): Promise<void> {
  // Excalidraw pastes at the pointer, and only while the canvas has the focus.
  const box = await interactiveCanvas(page).boundingBox();
  if (!box) throw new Error("The canvas is not visible");
  await selectTool(page, "selection");
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await page.evaluate((data) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", data);
    document.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
  }, text);
}
