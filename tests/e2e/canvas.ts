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
 * Waits until the canvas shows its board and accepts input, and the board is open in storage:
 * it is saved as it is drawn on, and the home screen lists it.
 */
export async function waitForCanvas(page: Page): Promise<void> {
  await waitForCanvasOnScreen(page);
  await expect(page.getByTestId("editor")).toHaveAttribute("data-role", /^(editor|viewer)$/);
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
 * Runs `action`, which must change the drawing, and waits until that change is in storage: the
 * autosave has written at least once more and reports "Saved".
 */
export async function andWaitForSave(page: Page, action: () => Promise<void>): Promise<void> {
  const before = await saveCount(page);
  await action();
  await expect
    .poll(() => saveCount(page), { message: "the draft is saved" })
    .toBeGreaterThan(before);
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
  const start = at(from);
  const end = at(to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 4 });
  await page.mouse.up();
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
