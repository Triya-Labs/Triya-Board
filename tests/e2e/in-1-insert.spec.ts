import type { Page } from "@playwright/test";
import { openEditor } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  chooseMode,
  choosePages,
  choosePdf,
  confirmInsert,
  damagedPdf,
  imagesOnCanvas,
  insertDialog,
  insertFromPdf,
  moreToolsMenu,
  openInsertDialog,
  openInsertDialogFromToolbar,
  openMoreTools,
  openPdfInDialog,
  PAGE,
  passwordPdf,
  pictureFacts,
  samplePdf,
} from "./pdfInsert.ts";

/** How much of the view the inserted pictures take, and where their middle is, as shares. */
async function placeInView(page: Page, ids: readonly string[]) {
  return page.evaluate((wanted) => {
    const canvas = window.__triyaCanvas;
    if (!canvas) throw new Error("The canvas test hook is missing");
    const state = canvas.getAppState();
    const zoom = state.zoom.value;
    const view = {
      x: -state.scrollX,
      y: -state.scrollY,
      width: state.width / zoom,
      height: state.height / zoom,
    };
    const images = canvas.getElements().filter((element) => wanted.includes(element.id));
    const left = Math.min(...images.map((image) => image.x));
    const right = Math.max(...images.map((image) => image.x + image.width));
    const top = Math.min(...images.map((image) => image.y));
    const bottom = Math.max(...images.map((image) => image.y + image.height));
    return {
      fill: Math.max((right - left) / view.width, (bottom - top) / view.height),
      middleX: ((left + right) / 2 - view.x) / view.width,
      middleY: ((top + bottom) / 2 - view.y) / view.height,
    };
  }, ids);
}

test.describe("IN-1, IN-2: inserting PDF pages as reference images", () => {
  test("two pages go in as two images in a row, centred, within 55–75 % of the view", async ({
    page,
  }) => {
    await openEditor(page);
    await insertFromPdf(page, samplePdf([PAGE.A4, PAGE.A4, PAGE.A4]), {
      pageCount: 3,
      pages: [1, 3],
      mode: "reference",
    });

    const images = await imagesOnCanvas(page);
    expect(images).toHaveLength(2);
    const [first, second] = images;
    if (!first || !second) throw new Error("two images");
    // Ordinary pictures: not locked, on no sheet, no metadata of the app's.
    for (const image of images) {
      expect(image).toMatchObject({ locked: false, frameId: null, kind: undefined });
    }
    // In a row, left to right in page order, the same height.
    expect(second.x).toBeGreaterThan(first.x + first.width);
    expect(second.y).toBeCloseTo(first.y, 3);
    expect(second.height).toBeCloseTo(first.height, 3);
    expect(first.width / first.height).toBeCloseTo(210 / 297, 2);
    // Page 1 has the red box, page 3 the blue one: the pictures are of the pages chosen.
    expect((await pictureFacts(page, first.fileId)).red).toBeGreaterThan(0.02);
    expect((await pictureFacts(page, second.fileId)).red).toBe(0);

    const place = await placeInView(
      page,
      images.map((image) => image.id),
    );
    expect(place.fill).toBeGreaterThanOrEqual(0.55);
    expect(place.fill).toBeLessThanOrEqual(0.75);
    expect(place.middleX).toBeCloseTo(0.5, 1);
    expect(place.middleY).toBeCloseTo(0.5, 1);

    // The message after the insert says how much was stored (IN-5).
    await expect(page.getByTestId("notice").filter({ hasText: "Inserted 2 pages" })).toContainText(
      /\d+(\.\d)? (kB|MB) of pictures/,
    );
  });

  test("a page goes in as a PNG at 300 DPI", async ({ page }) => {
    await openEditor(page);
    await insertFromPdf(page, samplePdf([PAGE.A4]), {
      pageCount: 1,
      pages: [1],
      mode: "reference",
    });
    const [image] = await imagesOnCanvas(page);
    if (!image) throw new Error("no image");
    const facts = await pictureFacts(page, image.fileId);
    expect(facts.mimeType).toBe("image/png");
    expect(facts.width).toBe(Math.floor((PAGE.A4.width / 72) * 300));
    expect(facts.height).toBe(Math.floor((PAGE.A4.height / 72) * 300));
  });

  test("a PDF can be dropped onto the dialog", async ({ page }) => {
    await openEditor(page);
    await openInsertDialog(page);
    const bytes = [...samplePdf([PAGE.A4, PAGE.A4])];
    const transfer = await page.evaluateHandle((data) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(
        new File([new Uint8Array(data)], "dropped.pdf", { type: "application/pdf" }),
      );
      return dataTransfer;
    }, bytes);
    await page.getByTestId("insert-drop").dispatchEvent("drop", { dataTransfer: transfer });
    await expect(page.getByTestId("insert-pages").locator("li")).toHaveCount(2);
    await expect(insertDialog(page)).toContainText("dropped.pdf");
    // Thumbnails are drawn as they come into view.
    await expect
      .poll(() =>
        page.getByTestId("insert-thumb-1").evaluate((canvas: HTMLCanvasElement) => canvas.width),
      )
      .toBeGreaterThan(0);
  });

  test("a password-protected PDF and a damaged one get a clear message", async ({ page }) => {
    await openEditor(page);
    await openInsertDialog(page);
    await choosePdf(page, passwordPdf(), "locked.pdf");
    await expect(page.getByTestId("insert-problem")).toContainText("password");
    await choosePdf(page, damagedPdf(), "broken.pdf");
    await expect(page.getByTestId("insert-problem")).toContainText("could not be read");
    // A good file after a bad one opens as usual.
    await openPdfInDialog(page, samplePdf([PAGE.A4]), 1);
    await press(page, page.getByTestId("insert-cancel"));
    await expect(insertDialog(page)).toHaveCount(0);
    expect(await imagesOnCanvas(page)).toEqual([]);
  });

  test("the dialog reopens in the last-used mode (IN-4)", async ({ page }) => {
    await openEditor(page);
    await openInsertDialog(page);
    await openPdfInDialog(page, samplePdf([PAGE.A4]), 1);
    // Reference images are the first answer.
    await expect(page.getByTestId("insert-mode-reference")).toHaveAttribute("aria-checked", "true");
    await chooseMode(page, "background");
    await confirmInsert(page);

    await openInsertDialog(page);
    await openPdfInDialog(page, samplePdf([PAGE.A4]), 1);
    await expect(page.getByTestId("insert-mode-background")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await press(page, page.getByTestId("insert-cancel"));

    // And after a reload, from the device's settings.
    await page.reload();
    await openEditor(page, new URL(page.url()).pathname);
    await openInsertDialog(page);
    await openPdfInDialog(page, samplePdf([PAGE.A4]), 1);
    await expect(page.getByTestId("insert-mode-background")).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});

test.describe("IN-1: Insert PDF pages in the toolbar's More tools menu (D-115)", () => {
  test("is the menu's first entry, and pages go in from there", async ({ page }) => {
    await openEditor(page);
    const cue = page.getByTestId("first-use-cue");
    await expect(cue).toBeVisible();

    const menu = await openMoreTools(page);
    // Triya Board's entry comes first, then Excalidraw's own tools (PRV-1 hides the rest).
    const labels = (await menu.locator("button").filter({ visible: true }).allInnerTexts()).map(
      (text) => text.split("\n")[0]?.trim() ?? "",
    );
    expect(labels).toEqual(["Insert PDF pages…", "Frame tool", "Laser pointer"]);
    // On a blank board the first-use cue under the toolbar steps aside for the menu.
    await expect(cue).toBeHidden();

    await press(page, menu.getByTestId("more-tools-insert-pdf"));
    await expect(insertDialog(page)).toBeVisible();
    await expect(moreToolsMenu(page)).toHaveCount(0);
    await openPdfInDialog(page, samplePdf([PAGE.A4, PAGE.A4]), 2);
    await chooseMode(page, "reference");
    await choosePages(page, [2]);
    await confirmInsert(page);
    await expect.poll(async () => (await imagesOnCanvas(page)).length).toBe(1);
  });

  test("a dialog closed without inserting gives the keyboard back to the menu's button", async ({
    page,
  }) => {
    await openEditor(page);
    await openInsertDialogFromToolbar(page);
    await page.keyboard.press("Escape");
    await expect(insertDialog(page)).toHaveCount(0);
    await expect(page.locator(".App-toolbar__extra-tools-trigger")).toBeFocused();
    await expect(page.getByTestId("first-use-cue")).toBeVisible();
  });

  test("Excalidraw's own entries still work below it", async ({ page }) => {
    await openEditor(page);
    const menu = await openMoreTools(page);
    await press(page, menu.getByTestId("toolbar-frame"));
    await expect(moreToolsMenu(page)).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => window.__triyaCanvas?.getAppState().activeTool.type))
      .toBe("frame");
    // Opened again, the entry is there again, once.
    await openMoreTools(page);
    await expect(moreToolsMenu(page).getByTestId("more-tools-insert-pdf")).toHaveCount(1);
  });
});
