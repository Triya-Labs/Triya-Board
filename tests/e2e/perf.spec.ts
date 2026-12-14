import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { Browser, BrowserContextOptions, Page, TestInfo } from "@playwright/test";
import { BENCH_SCENE_KEY } from "../../bench/sceneKey.ts";
import { APP_URL, BENCH_URL } from "../../playwright.config.ts";
import {
  MAX_DRAWING_WORK_RATIO_VS_PLAIN_EXCALIDRAW,
  MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW,
  PDF_BUILD_MAX_MS,
} from "../../src/core/limits.ts";
import { backupStatus } from "./backup.ts";
import { boardPath, dropFiles, waitForCanvas } from "./canvas.ts";
import { EGRESS_MESSAGE, expect, test, watchEgress } from "./fixtures.ts";
import { startAtHome, storedRows } from "./home.ts";
import { linkMirror, withMirrorFolder } from "./mirror.ts";
import type { SheetBoard } from "./sheetBoard.ts";
import { sheetBoard } from "./sheetBoard.ts";
import { authorDialog, skipAuthorPrompt, waitForStoredStrips } from "./strip.ts";

/**
 * PERF-1 start-up guard (ARCHITECTURE §12, docs/TESTING.md).
 *
 * Compares how long the Triya Board editor takes to show a canvas that accepts input with how
 * long plain Excalidraw takes, built from the same package and served the same way (the bench
 * page). It is a guard against regressions, not the PRD's side-by-side check against
 * excalidraw.com, which is done by hand at milestone M4.
 *
 * Every measurement is a cold start in a fresh browser context: empty cache, no service worker.
 * App and bench runs alternate so that drift on the machine affects both equally, the first
 * pair is thrown away as warm-up, and the medians are compared.
 */
const MEASURED_RUNS = 25;

// One measurement at a time: the two checks in this file must not run side by side, or each
// would slow the other's pages down.
test.describe.configure({ mode: "default" });

declare global {
  interface Window {
    __canvasReadyAt?: number;
    __drawingShownAt?: number;
    __sheetsReadyAt?: number;
    /** Plain Excalidraw on the bench page (bench/main.tsx). */
    __benchApi?: ExcalidrawImperativeAPI;
  }
}

async function timeToInteractiveCanvas(browser: Browser, url: string): Promise<number> {
  const context = await browser.newContext();
  try {
    const guard = await watchEgress(context, new URL(url).origin);
    const page = await context.newPage();
    // Record, inside the page, the moment the canvas that takes pointer input first exists.
    // performance.now() counts from the start of the navigation.
    await page.addInitScript(() => {
      const check = () => {
        if (
          window.__canvasReadyAt === undefined &&
          document.querySelector("canvas.excalidraw__canvas.interactive")
        ) {
          window.__canvasReadyAt = performance.now();
          observer.disconnect();
        }
      };
      const observer = new MutationObserver(check);
      observer.observe(document, { childList: true, subtree: true });
    });
    await page.goto(url);
    await page.waitForFunction(() => window.__canvasReadyAt !== undefined);
    const readyAt = await page.evaluate(() => window.__canvasReadyAt ?? Number.NaN);
    expect(guard.violations, EGRESS_MESSAGE).toEqual([]);
    return readyAt;
  } finally {
    await context.close();
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 1
      ? sorted[middle]
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  if (value === undefined) throw new Error("No measurements");
  return value;
}

test("PERF-1: the editor is interactive no more than 10 % later than plain Excalidraw", async ({
  browser,
}, testInfo) => {
  test.setTimeout(180_000);

  // Warm-up pair: lets the browser and both servers settle. Not counted.
  await timeToInteractiveCanvas(browser, `${BENCH_URL}/`);
  await timeToInteractiveCanvas(browser, `${APP_URL}/`);

  const app: number[] = [];
  const bench: number[] = [];
  for (let run = 0; run < MEASURED_RUNS; run += 1) {
    // Alternate which page goes first, so neither always gets the quieter slot.
    if (run % 2 === 0) {
      bench.push(await timeToInteractiveCanvas(browser, `${BENCH_URL}/`));
      app.push(await timeToInteractiveCanvas(browser, `${APP_URL}/`));
    } else {
      app.push(await timeToInteractiveCanvas(browser, `${APP_URL}/`));
      bench.push(await timeToInteractiveCanvas(browser, `${BENCH_URL}/`));
    }
  }

  const appMedian = median(app);
  const benchMedian = median(bench);
  const ratio = appMedian / benchMedian;
  const round = (values: number[]) => values.map((value) => Math.round(value));
  const summary = [
    `Triya Board editor: median ${appMedian.toFixed(0)} ms  ${JSON.stringify(round(app))}`,
    `Plain Excalidraw:   median ${benchMedian.toFixed(0)} ms  ${JSON.stringify(round(bench))}`,
    `Ratio: ${ratio.toFixed(3)} (limit ${MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW})`,
  ].join("\n");
  console.log(summary);
  await testInfo.attach("startup-timings.txt", { body: summary, contentType: "text/plain" });

  expect(ratio, summary).toBeLessThanOrEqual(MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW);
});

/**
 * The same guard with a drawing on the board (Phase 3): three sheets and 500 shapes. Triya Board
 * opens it as a stored board; plain Excalidraw starts with the same drawing from its origin's
 * local storage, which is where excalidraw.com keeps a drawing between visits. Since Phase 4 the
 * sheets carry title strips; they are part of the stored drawing, and plain Excalidraw is given
 * them too, as the ordinary shapes and text they are.
 *
 * Measured is the moment the drawing is on the canvas: two animation frames after the page first
 * holds all of its elements, by which time the canvas has been painted with them. Every
 * measurement is again a cold start in a fresh context (empty cache, no service worker) that is
 * given only the stored drawing.
 */
const SHAPES = 500;
const SHEETS = 3;

interface Shown {
  /** When the drawing was on the canvas, in ms from the start of the navigation. */
  readonly drawing: number;
  /** When Triya Board's sheet layer was up as well. Not there in plain Excalidraw. */
  readonly sheets: number | undefined;
}

async function timeToDrawing(
  browser: Browser,
  url: string,
  storageState: BrowserContextOptions["storageState"],
  elementCount: number,
): Promise<Shown> {
  const context = await browser.newContext({ storageState });
  try {
    const guard = await watchEgress(context, new URL(url).origin);
    const page = await context.newPage();
    await page.addInitScript((count) => {
      const held = () =>
        window.__triyaCanvas?.getElements().length ??
        window.__benchApi?.getSceneElements().length ??
        0;
      const look = () => {
        if (window.__drawingShownAt === undefined && held() >= count) {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              window.__drawingShownAt = performance.now();
            }),
          );
          return;
        }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
      const lookForSheets = () => {
        if (document.querySelector('[data-testid="sheet-overlay"]')) {
          window.__sheetsReadyAt = performance.now();
          return;
        }
        requestAnimationFrame(lookForSheets);
      };
      requestAnimationFrame(lookForSheets);
    }, elementCount);
    await page.goto(url);
    await page.waitForFunction(() => window.__drawingShownAt !== undefined);
    const isApp = new URL(url).origin === new URL(APP_URL).origin;
    if (isApp) await page.waitForFunction(() => window.__sheetsReadyAt !== undefined);
    const shown = await page.evaluate(() => ({
      drawing: window.__drawingShownAt ?? Number.NaN,
      sheets: window.__sheetsReadyAt,
    }));
    expect(guard.violations, EGRESS_MESSAGE).toEqual([]);
    return shown;
  } finally {
    await context.close();
  }
}

/** A board stored in the app, and the same drawing for plain Excalidraw. */
interface StoredBoard {
  /** The board's address in the app, `/b/<id>`. */
  readonly path: string;
  /** What the app's origin holds: the stored board. Every measured start is given only this. */
  readonly appState: BrowserContextOptions["storageState"];
  /** The same drawing, title strips and all, where the bench page starts from it. */
  readonly benchState: BrowserContextOptions["storageState"];
  /** The elements as stored, title strips included. */
  readonly stored: unknown[];
}

/**
 * Puts a drawing on a board, the way a user brings one in (a dropped `.excalidraw` file), and
 * keeps what the browser then holds. Plain Excalidraw is given the drawing as the app keeps it,
 * title strips and all: both pages put the very same elements on the canvas.
 */
async function storedBoard(browser: Browser, board: SheetBoard): Promise<StoredBoard> {
  const seeding = await browser.newContext();
  await watchEgress(seeding, new URL(APP_URL).origin);
  const seedPage = await seeding.newPage();
  await startAtHome(seedPage);
  await dropFiles(seedPage, seedPage.getByTestId("home"), [
    {
      name: "Three sheets.excalidraw",
      mimeType: "application/json",
      bytes: Buffer.from(board.json),
    },
  ]);
  await waitForCanvas(seedPage);
  const path = boardPath(seedPage);
  // A device's first board with sheets asks for the author's name (TTL-3). It is answered here,
  // once, so that no measured start has a question to put.
  await expect(authorDialog(seedPage)).toBeVisible();
  await skipAuthorPrompt(seedPage);
  // The sheets were taken for sheets, and each got its title strip (TTL-1). The strips are
  // ordinary elements and are stored with the drawing.
  const strips = await waitForStoredStrips(seedPage);
  expect(new Set(strips.map((part) => part.sheetId)).size).toBe(SHEETS);
  expect(
    await seedPage.evaluate(
      () =>
        (window.__triyaCanvas?.getElements() ?? []).filter(
          (element) => element.customData?.triya?.kind === "sheet",
        ).length,
    ),
  ).toBe(SHEETS);
  const drafts = await storedRows(seedPage, "drafts");
  const stored = (drafts.find((row) => row.boardId === path.replace("/b/", ""))?.elements ??
    []) as unknown[];
  expect(stored).toHaveLength(board.elementCount + strips.length);
  const appState = await seeding.storageState({ indexedDB: true });
  await seeding.close();
  const drawing = JSON.stringify({ ...JSON.parse(board.json), elements: stored });
  const benchState: BrowserContextOptions["storageState"] = {
    cookies: [],
    origins: [{ origin: BENCH_URL, localStorage: [{ name: BENCH_SCENE_KEY, value: drawing }] }],
  };
  return { path, appState, benchState, stored };
}

test("PERF-1: a board with three sheets and 500 shapes is on the canvas no more than 10 % later than the same drawing in plain Excalidraw", async ({
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const board = sheetBoard(SHAPES);
  expect(board.elementCount).toBe(SHAPES + SHEETS);

  const { path, appState, benchState, stored } = await storedBoard(browser, board);
  const appUrl = `${APP_URL}${path}`;
  const benchUrl = `${BENCH_URL}/`;
  const timeApp = () => timeToDrawing(browser, appUrl, appState, stored.length);
  const timeBench = () => timeToDrawing(browser, benchUrl, benchState, stored.length);

  await timeBench();
  await timeApp();

  const app: Shown[] = [];
  const bench: Shown[] = [];
  for (let run = 0; run < MEASURED_RUNS; run += 1) {
    if (run % 2 === 0) {
      bench.push(await timeBench());
      app.push(await timeApp());
    } else {
      app.push(await timeApp());
      bench.push(await timeBench());
    }
  }

  const appDrawing = app.map((shown) => shown.drawing);
  const benchDrawing = bench.map((shown) => shown.drawing);
  const appSheets = app.map((shown) => shown.sheets ?? Number.NaN);
  const appMedian = median(appDrawing);
  const benchMedian = median(benchDrawing);
  const ratio = appMedian / benchMedian;
  const round = (values: number[]) => values.map((value) => Math.round(value));
  const summary = [
    `Board with ${SHEETS} sheets, their title strips and ${SHAPES} shapes`,
    `Triya Board editor: median ${appMedian.toFixed(0)} ms  ${JSON.stringify(round(appDrawing))}`,
    `Plain Excalidraw:   median ${benchMedian.toFixed(0)} ms  ${JSON.stringify(round(benchDrawing))}`,
    `Ratio: ${ratio.toFixed(3)} (limit ${MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW})`,
    `Sheet layer up in Triya Board: median ${median(appSheets).toFixed(0)} ms  ${JSON.stringify(round(appSheets))}`,
  ].join("\n");
  console.log(summary);
  await testInfo.attach("startup-timings-with-sheets.txt", {
    body: summary,
    contentType: "text/plain",
  });

  expect(ratio, summary).toBeLessThanOrEqual(MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW);
});

/**
 * The same board with a folder mirror linked (Phase 9, STO-2). The mirror's code is fetched and
 * its first run starts only after the board is on the canvas, and nothing of it runs while a
 * pointer is down (tests/e2e/sto-2-mirror.spec.ts). Here the cost at start-up is measured: two
 * browser contexts hold the same stored board, one with a mirror linked, and their reloads
 * alternate. A linked folder cannot be carried into a fresh context, so these are warm reloads,
 * compared with each other rather than with plain Excalidraw.
 */
test("PERF-1: with a folder mirror linked, the same board is on the canvas no more than 10 % later than without", async ({
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const board = sheetBoard(SHAPES);

  const seed = async (mirror: boolean) => {
    const context = await browser.newContext();
    const guard = await watchEgress(context, new URL(APP_URL).origin);
    if (mirror) await withMirrorFolder(context);
    const page = await context.newPage();
    await startAtHome(page);
    await dropFiles(page, page.getByTestId("home"), [
      {
        name: "Three sheets.excalidraw",
        mimeType: "application/json",
        bytes: Buffer.from(board.json),
      },
    ]);
    await waitForCanvas(page);
    await expect(authorDialog(page)).toBeVisible();
    await skipAuthorPrompt(page);
    await waitForStoredStrips(page);
    const count = await page.evaluate(() => window.__triyaCanvas?.getElements().length ?? 0);
    if (mirror) await linkMirror(page);
    await context.addInitScript((elements) => {
      const look = () => {
        if ((window.__triyaCanvas?.getElements().length ?? 0) >= elements) {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              window.__drawingShownAt = performance.now();
            }),
          );
          return;
        }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }, count);
    const reload = async () => {
      await page.reload();
      await page.waitForFunction(() => window.__drawingShownAt !== undefined);
      return page.evaluate(() => window.__drawingShownAt ?? Number.NaN);
    };
    return { context, guard, page, reload };
  };

  const plain = await seed(false);
  const mirrored = await seed(true);
  try {
    await plain.reload();
    await mirrored.reload();
    const without: number[] = [];
    const withMirror: number[] = [];
    for (let run = 0; run < MEASURED_RUNS; run += 1) {
      if (run % 2 === 0) {
        without.push(await plain.reload());
        withMirror.push(await mirrored.reload());
      } else {
        withMirror.push(await mirrored.reload());
        without.push(await plain.reload());
      }
    }
    // The mirror was at work in its context all along.
    await expect(backupStatus(mirrored.page)).toHaveAttribute("data-mirror", "current");
    await expect(backupStatus(mirrored.page)).toHaveAttribute("data-mirror-role", "runner");

    const ratio = median(withMirror) / median(without);
    const round = (values: number[]) => values.map((value) => Math.round(value));
    const summary = [
      `Board with ${SHEETS} sheets and ${SHAPES} shapes, warm reloads`,
      `Without a mirror: median ${median(without).toFixed(0)} ms  ${JSON.stringify(round(without))}`,
      `Mirror linked:    median ${median(withMirror).toFixed(0)} ms  ${JSON.stringify(round(withMirror))}`,
      `Ratio: ${ratio.toFixed(3)} (limit ${MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW})`,
    ].join("\n");
    console.log(summary);
    await testInfo.attach("startup-timings-with-mirror.txt", {
      body: summary,
      contentType: "text/plain",
    });
    expect(ratio, summary).toBeLessThanOrEqual(MAX_STARTUP_RATIO_VS_PLAIN_EXCALIDRAW);
    expect(plain.guard.violations, EGRESS_MESSAGE).toEqual([]);
    expect(mirrored.guard.violations, EGRESS_MESSAGE).toEqual([]);
  } finally {
    await plain.context.close();
    await mirrored.context.close();
  }
});

/**
 * How long the PDF of the same board takes (phase 6): three sheets, 500 shapes, a title strip on
 * each sheet. The first PDF of a session is the one that counts: it includes fetching the PDF
 * engine and the font files, which are not part of the app's start. A second one is made and
 * reported beside it.
 */
test("OUT-1: the PDF of a board with three sheets and 500 shapes is made within 5 seconds", async ({
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  const board = sheetBoard(SHAPES);
  const context = await browser.newContext();
  try {
    const guard = await watchEgress(context, new URL(APP_URL).origin);
    const page = await context.newPage();
    await startAtHome(page);
    await dropFiles(page, page.getByTestId("home"), [
      {
        name: "Three sheets.excalidraw",
        mimeType: "application/json",
        bytes: Buffer.from(board.json),
      },
    ]);
    await waitForCanvas(page);
    await expect(authorDialog(page)).toBeVisible();
    await skipAuthorPrompt(page);
    const strips = await waitForStoredStrips(page);
    expect(new Set(strips.map((part) => part.sheetId)).size).toBe(SHEETS);

    const make = () =>
      page.evaluate(async () => {
        const hook = window.__triyaPdf;
        if (!hook) throw new Error("The PDF engine is not exposed to the tests");
        const startedAt = performance.now();
        const pdf = await hook.build({
          identity: { title: "Three sheets", number: null, revision: "A" },
          draft: false,
        });
        const took = performance.now() - startedAt;
        const drawn = pdf.pages.flatMap((made) => made.drawn);
        return {
          took,
          engine: pdf.engine,
          pages: pdf.pages.length,
          bytes: pdf.bytes.byteLength,
          elements: drawn.length,
          pictures: drawn.filter((element) => element.emitter === "raster").length,
        };
      });
    const first = await make();
    const second = await make();

    const summary = [
      `First PDF of the session:  ${first.took.toFixed(0)} ms (limit ${PDF_BUILD_MAX_MS} ms)`,
      `Second PDF:                ${second.took.toFixed(0)} ms`,
      `${first.pages} pages, ${first.elements} elements drawn, ${first.pictures} as pictures, ${(first.bytes / 1024).toFixed(0)} kB`,
    ].join("\n");
    console.log(summary);
    await testInfo.attach("pdf-timings.txt", { body: summary, contentType: "text/plain" });

    expect(first.engine).toBe("vector-1");
    expect(first.pages).toBe(SHEETS);
    // Most of the 500 shapes are on a sheet, and none of these plain shapes needs a picture.
    expect(first.elements).toBeGreaterThan(400);
    expect(first.pictures).toBe(0);
    expect(first.took, summary).toBeLessThanOrEqual(PDF_BUILD_MAX_MS);
    expect(second.took, summary).toBeLessThanOrEqual(PDF_BUILD_MAX_MS);
    expect(guard.violations, EGRESS_MESSAGE).toEqual([]);
  } finally {
    await context.close();
  }
});

/**
 * PERF-1, the other half: drawing is never slower (Phase 12). On a board of more than 1,000
 * elements (three sheets, their title strips and 1,000 shapes), the same scripted strokes are
 * made in Triya Board and in plain Excalidraw: a freehand line, then a pan with the hand tool,
 * each one pointer move per screen frame for two seconds. What is compared is the page's
 * main-thread work per frame meanwhile (Chrome's own count, `TaskDuration`): scripts, style,
 * layout and paint, which is where any work of Triya Board's on the pointer's path (ARCHITECTURE
 * §12: none) would show. The whole board is in view, so panning redraws all of it.
 *
 * Why not the time between frames: at the screen's refresh rate both pages show 16.7 ms whatever
 * they do, and with the rate unlocked the headless browser's software compositor dominates it,
 * which counts every extra control on screen and nothing a real tablet's GPU would notice.
 * The time between frames is still reported beside the result.
 */
const BUSY_SHAPES = 1000;
const STROKE_FRAMES = 120;
const DRAWING_RUNS = 9;

interface Strokes {
  /** Main-thread work per frame during the freehand stroke, in ms. */
  readonly draw: number;
  /** Main-thread work per frame during the pan, in ms. */
  readonly pan: number;
  /** Mean time between frames during the freehand stroke and the pan, in ms: for the report. */
  readonly frames: { readonly draw: number; readonly pan: number };
}

/** Makes one stroke with the tool in hand and returns the time between its frames. */
async function strokeFrameTimes(page: Page, tool: "freedraw" | "hand"): Promise<number[]> {
  await page.locator(`label:has([data-testid="toolbar-${tool}"])`).click();
  return page.evaluate(
    async ({ frames, tool }) => {
      const target = document.querySelector("canvas.excalidraw__canvas.interactive");
      if (!target) throw new Error("No canvas");
      const capture = Element.prototype.setPointerCapture;
      Element.prototype.setPointerCapture = function (this: Element, id: number) {
        try {
          capture.call(this, id);
        } catch {
          // A pointer made up by a script cannot always be captured.
        }
      };
      const box = target.getBoundingClientRect();
      const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      const radius = Math.min(box.width, box.height) * 0.2;
      const send = (type: string, x: number, y: number) =>
        target.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 1,
            pointerType: "mouse",
            isPrimary: true,
            clientX: x,
            clientY: y,
            button: type === "pointermove" ? -1 : 0,
            buttons: type === "pointerup" ? 0 : 1,
            bubbles: true,
            cancelable: true,
            composed: true,
          }),
        );
      const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
      // A loop for the pencil; a sweep back and forth for the pan, so the view ends where it began.
      const at = (step: number) => {
        const share = step / frames;
        return tool === "freedraw"
          ? {
              x: centre.x + radius * Math.cos(share * 4 * Math.PI),
              y: centre.y + radius * Math.sin(share * 2 * Math.PI),
            }
          : { x: centre.x + radius * Math.sin(share * 2 * Math.PI), y: centre.y };
      };
      await frame();
      const start = at(0);
      send("pointerdown", start.x, start.y);
      const times: number[] = [];
      let last = await frame();
      for (let step = 1; step <= frames; step += 1) {
        const point = at(step);
        send("pointermove", point.x, point.y);
        const now = await frame();
        times.push(now - last);
        last = now;
      }
      const end = at(frames);
      send("pointerup", end.x, end.y);
      await frame();
      Element.prototype.setPointerCapture = capture;
      return times;
    },
    { frames: STROKE_FRAMES, tool },
  );
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

test("PERF-1: drawing and panning on a board of 1,000 elements take no more than 10 % more work per frame than in plain Excalidraw", async ({
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  await measureDrawing(browser, testInfo);
});

async function measureDrawing(browser: Browser, testInfo: TestInfo): Promise<void> {
  const board = sheetBoard(BUSY_SHAPES);
  const { path, appState, benchState, stored } = await storedBoard(browser, board);
  expect(stored.length).toBeGreaterThan(1000);

  const measure = async (url: string, storageState: BrowserContextOptions["storageState"]) => {
    const context = await browser.newContext({ storageState });
    try {
      const guard = await watchEgress(context, new URL(url).origin);
      const page = await context.newPage();
      await page.goto(url);
      if (new URL(url).origin === new URL(APP_URL).origin) {
        // A fresh context is the app's first visit, which downloads everything for offline use
        // in the background (27 MB, ARCHITECTURE §11). That one-time download would otherwise
        // run through the measured strokes, and the bench page has no offline copy to fetch.
        // So the app is measured as on every later visit: the offline copy saved, then a fresh
        // page load, which is what the bench page gets too.
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await page.reload();
      }
      await page.waitForFunction(
        (count) =>
          (window.__triyaCanvas?.getElements().length ??
            window.__benchApi?.getSceneElements().length ??
            0) >= count,
        stored.length,
      );
      if (new URL(url).origin === new URL(APP_URL).origin) {
        // Everything of Triya Board's is up: the sheet tools, their overlay, the library.
        await waitForCanvas(page);
        await expect(page.getByTestId("sheet-overlay")).toBeAttached();
      }
      // The whole board in view (Excalidraw's own "zoom to fit"), in both.
      await page
        .locator("canvas.excalidraw__canvas.interactive")
        .click({ position: { x: 5, y: 300 } });
      await page.keyboard.press("Shift+Digit1");
      // Excalidraw animates the zoom; measuring starts once the view has come to rest.
      await page.waitForFunction(async () => {
        const view = () => {
          const state = window.__triyaCanvas?.getAppState() ?? window.__benchApi?.getAppState();
          return state ? `${state.scrollX} ${state.scrollY} ${state.zoom.value}` : "";
        };
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
        const first = view();
        for (let look = 0; look < 5; look += 1) {
          await frame();
          if (view() !== first) return false;
        }
        return true;
      });
      const cdp = await context.newCDPSession(page);
      await cdp.send("Performance.enable");
      const mainThreadSeconds = async () => {
        const { metrics } = await cdp.send("Performance.getMetrics");
        return metrics.find((metric) => metric.name === "TaskDuration")?.value ?? 0;
      };
      const before = await mainThreadSeconds();
      const drawFrames = await strokeFrameTimes(page, "freedraw");
      const between = await mainThreadSeconds();
      const panFrames = await strokeFrameTimes(page, "hand");
      const after = await mainThreadSeconds();
      expect(guard.violations, EGRESS_MESSAGE).toEqual([]);
      return {
        draw: ((between - before) * 1000) / STROKE_FRAMES,
        pan: ((after - between) * 1000) / STROKE_FRAMES,
        frames: { draw: mean(drawFrames), pan: mean(panFrames) },
      } satisfies Strokes;
    } finally {
      await context.close();
    }
  };
  const appUrl = `${APP_URL}${path}`;
  const benchUrl = `${BENCH_URL}/`;

  // Warm-up pair, not counted.
  await measure(benchUrl, benchState);
  await measure(appUrl, appState);
  const app: Strokes[] = [];
  const bench: Strokes[] = [];
  for (let run = 0; run < DRAWING_RUNS; run += 1) {
    if (run % 2 === 0) {
      bench.push(await measure(benchUrl, benchState));
      app.push(await measure(appUrl, appState));
    } else {
      app.push(await measure(appUrl, appState));
      bench.push(await measure(benchUrl, benchState));
    }
  }

  const ratios = (["draw", "pan"] as const).map((kind) => {
    const appMedian = median(app.map((run) => run[kind]));
    const benchMedian = median(bench.map((run) => run[kind]));
    return { kind, appMedian, benchMedian, ratio: appMedian / benchMedian };
  });
  const round = (values: number[]) => values.map((value) => Math.round(value * 10) / 10);
  const summary = [
    `Board of ${stored.length} elements, ${STROKE_FRAMES} frames per stroke, main-thread work per frame`,
    ...ratios.map(
      ({ kind, appMedian, benchMedian, ratio }) =>
        `${kind === "draw" ? "Freehand line" : "Pan        "}: Triya Board ${appMedian.toFixed(2)} ms ${JSON.stringify(round(app.map((run) => run[kind])))}, plain Excalidraw ${benchMedian.toFixed(2)} ms ${JSON.stringify(round(bench.map((run) => run[kind])))}, ratio ${ratio.toFixed(3)}`,
    ),
    `Limit: ${MAX_DRAWING_WORK_RATIO_VS_PLAIN_EXCALIDRAW}`,
    "Time between frames (median), for the report:",
    ...(["draw", "pan"] as const).map(
      (kind) =>
        `${kind === "draw" ? "Freehand line" : "Pan        "}: Triya Board ${median(app.map((run) => run.frames[kind])).toFixed(1)} ms, plain Excalidraw ${median(bench.map((run) => run.frames[kind])).toFixed(1)} ms`,
    ),
  ].join("\n");
  console.log(summary);
  await testInfo.attach("drawing-work-per-frame.txt", { body: summary, contentType: "text/plain" });
  for (const { ratio } of ratios) {
    expect(ratio, summary).toBeLessThanOrEqual(MAX_DRAWING_WORK_RATIO_VS_PLAIN_EXCALIDRAW);
  }
}
