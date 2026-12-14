import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { boardPath, chooseFromPdfMenu, dragPointer } from "./canvas.ts";
import { closeDock, openDockTab } from "./dock.ts";
import { press } from "./fixtures.ts";
import { storedRows } from "./home.ts";
import { skipAuthorPrompt } from "./strip.ts";

/**
 * Helpers for sheets (SHT-1 … SHT-6). Triya Board's own controls are tapped or clicked through
 * `press()`, so the same spec runs with a mouse and by touch. Things on the canvas are reached
 * by their place in the drawing, turned into a place on the screen.
 */

export interface SheetOnCanvas {
  readonly id: string;
  readonly name: string;
  readonly size: string;
  readonly orientation: string;
  readonly order: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The sheets on the canvas, in drawing order: frames that carry sheet metadata. */
export async function sheetsOnCanvas(page: Page): Promise<SheetOnCanvas[]> {
  return page.evaluate(() => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    const sheets: SheetOnCanvas[] = [];
    for (const element of canvas.getElements()) {
      const triya = element.customData?.triya;
      if (element.type !== "frame" || triya?.kind !== "sheet") continue;
      sheets.push({
        id: element.id,
        name: element.name ?? "",
        size: triya.size,
        orientation: triya.orientation,
        order: triya.order,
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
      });
    }
    return sheets;
  });
}

/**
 * A property of what was drawn and of the sheets, in drawing order: everything on the canvas but
 * the parts of title strips. The app adds a strip to every sheet (TTL-1); the strips have a spec
 * of their own, and the specs about sheets look at what a person put on the board.
 */
export async function drawnValues(page: Page, property: string): Promise<unknown[]> {
  return page.evaluate((key) => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    return canvas
      .getElements()
      .filter((element) => {
        const kind = element.customData?.triya?.kind;
        return kind !== "titleStrip" && kind !== "stamp";
      })
      .map((element) => (element as unknown as Record<string, unknown>)[key]);
  }, property);
}

/** The types of what was drawn and of the sheets, in drawing order, without title strips. */
export async function drawnTypes(page: Page): Promise<string[]> {
  return (await drawnValues(page, "type")) as string[];
}

/** The names of the sheets' frames, in sheet-list order. */
export async function sheetNames(page: Page): Promise<string[]> {
  const sheets = await sheetsOnCanvas(page);
  return [...sheets].sort((a, b) => a.order - b.order).map((sheet) => sheet.name);
}

/**
 * Waits until the open board's stored draft holds exactly these sheets, by name, in sheet-list
 * order. A test that reloads waits for this first: it looks at what is in storage, so a save
 * that an earlier change has still pending cannot be mistaken for the one that matters.
 */
export async function waitForStoredSheets(page: Page, names: readonly string[]): Promise<void> {
  const boardId = boardPath(page).replace("/b/", "");
  await expect
    .poll(
      async () => {
        const drafts = await storedRows(page, "drafts");
        const draft = drafts.find((row) => row.boardId === boardId);
        const elements = (draft?.elements ?? []) as {
          type: string;
          name?: string;
          customData?: { triya?: { kind?: string; order?: number } };
        }[];
        return elements
          .filter((element) => element.customData?.triya?.kind === "sheet")
          .sort((a, b) => (a.customData?.triya?.order ?? 0) - (b.customData?.triya?.order ?? 0))
          .map((element) => element.name);
      },
      { message: "the sheets are in storage" },
    )
    .toEqual(names);
}

export type PaperSize = "A4" | "A3" | "A2" | "Letter" | "Tabloid";
export type Orientation = "portrait" | "landscape";

/** The paper chooser, once it is open. */
export const paperDialog = (page: Page): Locator => page.getByTestId("paper-dialog");

/** Which paper the open chooser offers. */
export async function offeredPaper(page: Page): Promise<string> {
  const pressed = paperDialog(page).locator('[aria-checked="true"]');
  await expect(pressed).toHaveCount(2);
  const ids = await pressed.evaluateAll((buttons) =>
    buttons.map((button) => (button as HTMLElement).dataset.testid ?? ""),
  );
  return ids.map((id) => id.replace(/^paper-(size|orientation)-/, "")).join(" ");
}

/**
 * Opens the paper chooser for a new sheet: "Add sheet" in the dock's Sheets tab (UI-12).
 * Returns whether the dock was opened for it, so that it can be closed again afterwards.
 */
export async function openPaperChooser(page: Page): Promise<boolean> {
  const opened = !(await page.getByTestId("sheet-panel").isVisible());
  await openDockTab(page, "sheets");
  await press(page, page.getByTestId("sheet-add"));
  await expect(paperDialog(page)).toBeVisible();
  return opened;
}

/**
 * Places a sheet through the chooser and waits until it is on the canvas. Without a paper, the
 * chooser's own offer is taken.
 *
 * The first sheet on a device brings the question for the author's name with it (TTL-3). It is
 * skipped here, unless the spec says it wants to answer it itself.
 */
export async function placeSheet(
  page: Page,
  paper?: { size: PaperSize; orientation: Orientation },
  options: { readonly authorPrompt?: "skip" | "leave" } = {},
): Promise<SheetOnCanvas> {
  const before = (await sheetsOnCanvas(page)).length;
  const openedDock = await openPaperChooser(page);
  if (paper) {
    await press(page, page.getByTestId(`paper-size-${paper.size}`));
    await press(page, page.getByTestId(`paper-orientation-${paper.orientation}`));
  }
  await press(page, page.getByTestId("paper-confirm"));
  await expect(paperDialog(page)).toHaveCount(0);
  if (options.authorPrompt !== "leave") await skipAuthorPrompt(page);
  await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(before + 1);
  // The dock was opened only to reach "Add sheet": it goes, as the menu did before it.
  if (openedDock && options.authorPrompt !== "leave") await closeDock(page);
  const placed = (await sheetsOnCanvas(page)).at(-1);
  if (!placed) throw new Error("The sheet was not placed");
  await sheetInView(page, placed);
  return placed;
}

/**
 * Runs "Fit to drawing" from the dock's Sheets tab (UI-12, SHT-5). The dock stays open: the
 * first sheet on a device may bring the author's question with it (TTL-3).
 */
export async function fitToDrawing(page: Page): Promise<void> {
  await openDockTab(page, "sheets");
  await expect(page.getByTestId("sheet-fit")).toBeEnabled();
  await press(page, page.getByTestId("sheet-fit"));
}

/** Opens the sheet list, the dock's Sheets tab, from the PDF menu. */
export async function openSheetList(page: Page): Promise<Locator> {
  const panel = page.getByTestId("sheet-panel");
  if (!(await panel.isVisible())) await chooseFromPdfMenu(page, "sheets");
  await expect(panel).toBeVisible();
  return panel;
}

/** The rows of the open sheet list, as text: "1 A3 landscape". */
export async function sheetListRows(page: Page): Promise<string[]> {
  return page
    .getByTestId("sheet-item")
    .evaluateAll((items) =>
      items.map((item) =>
        [
          item.querySelector(".tb-sheets__number")?.textContent,
          item.querySelector('[data-testid="sheet-label"]')?.textContent,
        ].join(" "),
      ),
    );
}

/** A row of the open sheet list, by the sheet's place in it, from 1. */
export function sheetRow(page: Page, number: number): Locator {
  return page.getByTestId("sheet-item").nth(number - 1);
}

interface View {
  readonly scrollX: number;
  readonly scrollY: number;
  readonly zoom: number;
}

async function view(page: Page): Promise<View> {
  return page.evaluate(() => {
    const state = window.__triyaCanvas?.getAppState();
    if (!state) throw new Error("The canvas test hook is missing");
    return { scrollX: state.scrollX, scrollY: state.scrollY, zoom: state.zoom.value };
  });
}

/**
 * Waits until the view has stopped moving: three looks in a row that agree. Good enough after
 * a zoom step, which is not animated. After a sheet was brought into view use `sheetInView`:
 * that animation can take most of a second to start in WebKit, and the view looks at rest
 * until then.
 */
export async function viewAtRest(page: Page): Promise<void> {
  let last: string | undefined;
  let agreed = 0;
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await view(page));
        agreed = now === last ? agreed + 1 : 0;
        last = now;
        return agreed;
      },
      { message: "the view has come to rest", intervals: [150] },
    )
    .toBeGreaterThanOrEqual(2);
}

/**
 * Waits until a sheet has been brought into view, and the view has stopped moving. A place on
 * the screen is only worth working out after this.
 *
 * "In view" is: the sheet is in the middle of the view, all of it is in view, and it takes up
 * a good part of the view. A sheet that was just placed or fitted is none of these before the
 * animation has started (no paper fits either test viewport at full size), so this cannot be
 * satisfied early.
 */
export async function sheetInView(
  page: Page,
  sheet: { x: number; y: number; width: number; height: number },
): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(({ x, y, width, height }) => {
          const state = window.__triyaCanvas?.getAppState();
          if (!state) throw new Error("The canvas test hook is missing");
          const zoom = state.zoom.value;
          const centred =
            Math.abs(state.width / 2 / zoom - state.scrollX - (x + width / 2)) < 0.5 &&
            Math.abs(state.height / 2 / zoom - state.scrollY - (y + height / 2)) < 0.5;
          const across = (width * zoom) / state.width;
          const down = (height * zoom) / state.height;
          const allOfIt = across <= 1 && down <= 1;
          const largeEnough = across >= 0.4 || down >= 0.4;
          return centred && allOfIt && largeEnough;
        }, sheet),
      { message: "the sheet has been brought into view" },
    )
    .toBe(true);
  await viewAtRest(page);
}

/** The place on the screen of a place in the drawing. */
export async function onScreen(
  page: Page,
  point: { x: number; y: number },
): Promise<{ x: number; y: number }> {
  return page.evaluate(({ x, y }) => {
    const state = window.__triyaCanvas?.getAppState();
    if (!state) throw new Error("The canvas test hook is missing");
    return {
      x: (x + state.scrollX) * state.zoom.value + state.offsetLeft,
      y: (y + state.scrollY) * state.zoom.value + state.offsetTop,
    };
  }, point);
}

/** The place in the drawing that is in the middle of the view. */
export async function viewCentre(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate(() => {
    const state = window.__triyaCanvas?.getAppState();
    if (!state) throw new Error("The canvas test hook is missing");
    return {
      x: state.width / 2 / state.zoom.value - state.scrollX,
      y: state.height / 2 / state.zoom.value - state.scrollY,
    };
  });
}

/**
 * Drags with the pointer from one place in the drawing to another, in steps, as a hand does.
 * `nudge` shifts the start by screen pixels, to take hold of a handle that sits just outside a
 * corner.
 */
export async function dragInDrawing(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  nudge: { x: number; y: number } = { x: 0, y: 0 },
): Promise<void> {
  const start = await onScreen(page, from);
  const end = await onScreen(page, to);
  await dragPointer(page, { x: start.x + nudge.x, y: start.y + nudge.y }, end, 5);
}

/** Clicks a place in the drawing. */
export async function clickInDrawing(page: Page, point: { x: number; y: number }): Promise<void> {
  const at = await onScreen(page, point);
  await page.mouse.click(at.x, at.y);
}

/** Zooms out with the canvas's own button, one tenth at a time, and waits for the result. */
export async function zoomOutTo(page: Page, zoom: number): Promise<void> {
  const now = () =>
    page.evaluate(() => window.__triyaCanvas?.getAppState().zoom.value ?? Number.NaN);
  const steps = Math.round(((await now()) - zoom) * 10);
  for (let step = 0; step < steps; step += 1) {
    await press(page, page.getByLabel("Zoom out", { exact: true }));
  }
  await expect.poll(now).toBeCloseTo(zoom, 5);
}

/** Undoes the last step with the canvas's own Undo button. */
export async function undo(page: Page): Promise<void> {
  await press(page, page.getByTestId("button-undo"));
}

export async function redo(page: Page): Promise<void> {
  await press(page, page.getByTestId("button-redo"));
}

/** How strongly the overlay covers a place in the drawing: 0 (not at all) to 255. */
export async function overlayAlphaAt(page: Page, point: { x: number; y: number }): Promise<number> {
  const at = await onScreen(page, point);
  return page.getByTestId("sheet-overlay").evaluate((element, { x, y }) => {
    const overlay = element as HTMLCanvasElement;
    const box = overlay.getBoundingClientRect();
    const scaleX = overlay.width / box.width;
    const scaleY = overlay.height / box.height;
    const context = overlay.getContext("2d");
    if (!context) throw new Error("The overlay has no drawing context");
    const pixel = context.getImageData(
      Math.round((x - box.left) * scaleX),
      Math.round((y - box.top) * scaleY),
      1,
      1,
    ).data;
    return pixel[3] ?? 0;
  }, at);
}
