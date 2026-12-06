import type { Page } from "@playwright/test";
import {
  andWaitForSave,
  boardPath,
  drawShape,
  elementTypes,
  interactiveCanvas,
  openEditor,
  selectTool,
  typeText,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { imagesOnCanvas, insertFromPdf, PAGE, pictureFacts, samplePdf } from "./pdfInsert.ts";
import { exportCurrentPdf, pageOperations, readPdf, waitForRevisions } from "./revisions.ts";
import { openSheetList, placeSheet } from "./sheets.ts";

/** Resolves once the service worker has installed (everything precached) and is active. */
async function waitForServiceWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    if (registration.active?.state !== "activated") {
      await new Promise<void>((resolve) => {
        const worker = registration.active;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "activated") resolve();
        });
      });
    }
  });
}

test.describe("PRV-2: installable and fully usable offline after first load", () => {
  test("after one online visit the app reloads and draws with the network off", async ({
    page,
    context,
  }) => {
    await openEditor(page);
    await waitForServiceWorker(page);

    await context.setOffline(true);
    await page.reload();

    await expect(interactiveCanvas(page)).toBeVisible();
    await page.waitForFunction(() => window.__triyaCanvas !== undefined);
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);

    // Draw, and write text, which needs a font that was never requested while online.
    await drawShape(page, "rectangle", { x: 0.5, y: 0.2 }, { x: 0.7, y: 0.35 });
    await selectTool(page, "text");
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("The canvas is not visible");
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.6);
    await page.keyboard.type("Offline");
    await page.keyboard.press("Escape");

    expect(await elementTypes(page)).toEqual(["rectangle", "text"]);
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() =>
      [...document.fonts].map((face) => ({ family: face.family, status: face.status })),
    );
    expect(fonts.filter((face) => face.status === "error")).toEqual([]);
    expect(fonts.some((face) => face.status === "loaded")).toBe(true);
  });

  test("after one online visit a sheet can be placed with the network off", async ({
    page,
    context,
  }) => {
    await openEditor(page);
    await waitForServiceWorker(page);

    await context.setOffline(true);
    await page.reload();
    await waitForCanvas(page);

    // The sheet tools are a part of the app that is fetched after the canvas: offline they come
    // from what the first visit stored.
    const sheet = await placeSheet(page);
    expect(sheet.name).toBe("Sheet 1 — A3 landscape");
    await openSheetList(page);
    await expect(page.getByTestId("sheet-item")).toHaveCount(1);
  });

  test("after one online visit a PDF with real text is made with the network off", async ({
    page,
    context,
  }) => {
    await openEditor(page);
    await waitForServiceWorker(page);

    await context.setOffline(true);
    await page.reload();
    await waitForCanvas(page);

    await andWaitForSave(page, async () => {
      await drawShape(page, "rectangle", { x: 0.42, y: 0.4 }, { x: 0.52, y: 0.5 });
      await typeText(page, "Made offline", { x: 0.55, y: 0.52 });
      await placeSheet(page, { size: "A4", orientation: "landscape" });
    });
    await waitForRevisions(page);

    // The PDF engine and the font files it reads were never asked for while online: they come
    // from what the first visit stored.
    const file = await exportCurrentPdf(page);
    const pdf = await readPdf(file.bytes);
    expect(pdf.pageCount).toBe(1);
    expect(pdf.pageTexts[0]).toContain("Made offline");
    const operations = await pageOperations(file.bytes);
    expect(operations.paintImageXObject ?? 0).toBe(0);
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  });

  test("after one online visit PDF pages are inserted with the network off (IN-1)", async ({
    page,
    context,
  }) => {
    await openEditor(page);
    await waitForServiceWorker(page);

    await context.setOffline(true);
    await page.reload();
    await waitForCanvas(page);

    // The insert dialog, pdf.js, its worker and the standard font the sample PDF names without
    // carrying it were never asked for while online.
    await insertFromPdf(page, samplePdf([PAGE.A4, PAGE.A4]), {
      pageCount: 2,
      pages: [1, 2],
      mode: "background",
    });
    await expect.poll(async () => (await imagesOnCanvas(page)).length).toBe(2);
    const [first] = await imagesOnCanvas(page);
    if (!first) throw new Error("no image");
    expect((await pictureFacts(page, first.fileId)).red).toBeGreaterThan(0.02);
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  });

  test("a deep link opened offline still reaches the app", async ({ page, context }) => {
    await openEditor(page);
    await waitForServiceWorker(page);
    await context.setOffline(true);

    // An address the server has no file for is answered by the app itself, from the cache.
    await page.goto("/some/future/route");
    await expect(page.getByTestId("home")).toBeVisible();
    await expect(page.getByTestId("board-link")).toHaveCount(1);

    // And so is the address of a board.
    await press(page, page.getByTestId("board-link"));
    await waitForCanvas(page);
    const board = boardPath(page);
    await page.goto(board);
    await waitForCanvas(page);
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  });

  test("the home screen, the Trash and the quick-sketch shortcut work offline, without ever having been opened online", async ({
    page,
    context,
  }) => {
    // The only online visit goes straight to the canvas: the other screens are never downloaded.
    await openEditor(page);
    const first = boardPath(page);
    await waitForServiceWorker(page);
    await context.setOffline(true);

    await page.goto("/");
    await expect(page.getByTestId("home")).toBeVisible();
    await press(page, page.getByTestId("new-project"));
    await page.getByTestId("project-name").fill("Offline project");
    await press(page, page.getByTestId("project-save"));
    await expect(
      page.locator('[data-testid="tree-project"][data-name="Offline project"]'),
    ).toBeVisible();

    await press(page, page.getByTestId("open-trash"));
    await expect(page.getByTestId("trash-empty")).toBeVisible();

    await page.goto("/?action=quick-sketch");
    await waitForCanvas(page);
    expect(boardPath(page)).not.toBe(first);
    // The title dialog is downloaded on demand too.
    await press(page, page.getByTestId("board-title"));
    await expect(page.getByTestId("rename-dialog")).toBeVisible();
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  });

  test("the service worker precaches every build output, fonts and lazy chunks included", async ({
    page,
  }) => {
    await openEditor(page);
    await waitForServiceWorker(page);

    const precached = await page.evaluate(async () => {
      const names = (await caches.keys()).filter((name) => name.includes("precache"));
      const urls: string[] = [];
      for (const name of names) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) urls.push(new URL(request.url).pathname);
      }
      return urls;
    });

    expect(precached).toContain("/index.html");
    expect(precached).toContain("/manifest.webmanifest");
    // Every script and stylesheet the page has loaded so far came from the build, and so must
    // be in the precache, together with the lazy chunks that were not needed yet.
    const loaded = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map((entry) => new URL(entry.name).pathname)
        .filter((path) => path.startsWith("/assets/")),
    );
    expect(loaded.length).toBeGreaterThan(1);
    for (const path of loaded) expect(precached, `${path} is precached`).toContain(path);
    expect(precached.filter((path) => path.startsWith("/assets/")).length).toBeGreaterThan(
      loaded.length,
    );
    // What pdf.js needs for PDFs made elsewhere: standard fonts, character maps, decoders.
    for (const file of [
      "/pdfjs/standard_fonts/FoxitSerif.pfb",
      "/pdfjs/standard_fonts/LiberationSans-Regular.ttf",
      "/pdfjs/cmaps/UniJIS-UCS2-H.bcmap",
      "/pdfjs/wasm/openjpeg.wasm",
    ]) {
      expect(precached, `${file} is precached`).toContain(file);
    }
    // All font families Excalidraw can draw with, not only the one in use.
    for (const family of [
      "Excalifont",
      "Nunito",
      "ComicShanns",
      "Lilita",
      "Liberation",
      "Virgil",
      "Cascadia",
      "Xiaolai",
    ]) {
      expect(
        precached.some((path) => path.startsWith(`/excalidraw-assets/fonts/${family}/`)),
        `${family} fonts are precached`,
      ).toBe(true);
    }
  });

  test("the web app manifest makes the app installable", async ({ page, request }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(href).toBe("/manifest.webmanifest");

    const response = await request.get("/manifest.webmanifest");
    expect(response.ok()).toBe(true);
    const manifest = (await response.json()) as {
      name: string;
      display: string;
      start_url: string;
      icons: { src: string; sizes: string; type: string; purpose?: string }[];
    };
    expect(manifest.name).toBe("Triya Board");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(
      expect.arrayContaining(["192x192", "512x512"]),
    );
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
    for (const icon of manifest.icons) {
      const image = await request.get(icon.src);
      expect(image.ok(), `${icon.src} exists`).toBe(true);
      expect(image.headers()["content-type"]).toContain("image/png");
    }
  });
});
