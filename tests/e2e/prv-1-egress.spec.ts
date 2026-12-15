import { readFileSync } from "node:fs";
import {
  dragOnCanvas,
  drawShape,
  elementTypes,
  interactiveCanvas,
  openEditor,
  openMainMenu,
  selectTool,
} from "./canvas.ts";
import { EGRESS_MESSAGE, expect, press, test, watchEgress } from "./fixtures.ts";
import { libraryItem, openLibrary, placeItem } from "./library.ts";
import { imagesOnCanvas, insertFromPdf, PAGE, samplePdf } from "./pdfInsert.ts";

const SAMPLE_IMAGE = new URL("../../public/icons/icon-192.png", import.meta.url);

test.describe("PRV-1: nothing leaves the device", () => {
  test("a full drawing session makes no off-origin request", async ({ page, egress, baseURL }) => {
    const requested: string[] = [];
    page.on("request", (request) => requested.push(request.url()));

    await openEditor(page);

    // Shapes, an arrow and a freehand stroke.
    await drawShape(page, "rectangle", { x: 0.5, y: 0.2 }, { x: 0.65, y: 0.32 });
    await drawShape(page, "diamond", { x: 0.7, y: 0.2 }, { x: 0.85, y: 0.32 });
    await drawShape(page, "arrow", { x: 0.5, y: 0.4 }, { x: 0.8, y: 0.45 });
    await drawShape(page, "freedraw", { x: 0.5, y: 0.5 }, { x: 0.8, y: 0.6 });

    // Text, which makes the library load a font.
    await selectTool(page, "text");
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("The canvas is not visible");
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.7);
    await page.keyboard.type("SK-001 Rev B");
    await page.keyboard.press("Escape");

    // An image, dropped onto the canvas.
    const bytes = [...readFileSync(SAMPLE_IMAGE)];
    const dataTransfer = await page.evaluateHandle((data) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data)], "sample.png", { type: "image/png" }));
      return transfer;
    }, bytes);
    await interactiveCanvas(page).dispatchEvent("drop", {
      dataTransfer,
      clientX: box.x + box.width * 0.6,
      clientY: box.y + box.height * 0.85,
    });
    await expect
      .poll(() => elementTypes(page))
      .toEqual(["rectangle", "diamond", "arrow", "freedraw", "text", "image"]);

    // Move things around, undo and redo.
    await selectTool(page, "selection");
    await dragOnCanvas(page, { x: 0.57, y: 0.26 }, { x: 0.6, y: 0.3 });
    await press(page, page.getByTestId("button-undo"));
    await press(page, page.getByTestId("button-redo"));

    // Open the panels a user would open: the menu, the help dialog and the library.
    await openMainMenu(page);
    // Excalidraw's own help, its shortcuts, is "Keyboard shortcuts" (HELP-2).
    await press(page, page.getByTestId("menu-shortcuts"));
    await expect(page.locator(".HelpDialog")).toBeVisible();
    // The dialog takes the keyboard a moment after it appears, and Escape only closes it once
    // it has. Pressing earlier sends the key to the page and leaves the dialog open.
    await expect(page.locator(".Modal :focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator(".HelpDialog")).toHaveCount(0);
    // The library panel draws a picture of every item, and places one on the board.
    await openLibrary(page);
    await expect(
      libraryItem(page, "starter", "North arrow").locator(".tb-library__preview svg"),
    ).toBeAttached();
    await placeItem(page, "starter", "PRELIMINARY stamp");

    // Let any deferred request (fonts, lazy chunks) go out before the guard checks.
    await page.waitForLoadState("networkidle");

    const origin = new URL(baseURL ?? "").origin;
    expect(requested.length).toBeGreaterThan(5);
    expect(
      requested.filter((url) => !url.startsWith(`${origin}/`) && !/^(data|blob):/.test(url)),
    ).toEqual([]);
    expect(egress.violations, EGRESS_MESSAGE).toEqual([]);
  });

  test("inserting PDF pages makes no off-origin request, and pdf.js reads only the app's files", async ({
    page,
    egress,
    baseURL,
  }) => {
    const requested: { url: string; status: number }[] = [];
    page.on("response", (response) =>
      requested.push({ url: response.url(), status: response.status() }),
    );
    await openEditor(page);
    await insertFromPdf(page, samplePdf([PAGE.A4, PAGE.A4]), {
      pageCount: 2,
      pages: [1, 2],
      mode: "reference",
    });
    await expect.poll(async () => (await imagesOnCanvas(page)).length).toBe(2);
    await page.waitForLoadState("networkidle");

    const origin = new URL(baseURL ?? "").origin;
    expect(
      requested.filter(({ url }) => !url.startsWith(`${origin}/`) && !/^(data|blob):/.test(url)),
    ).toEqual([]);
    // The sample names Helvetica without carrying it: pdf.js took the font from the app.
    const pdfjsFiles = requested.filter(({ url }) => url.startsWith(`${origin}/pdfjs/`));
    expect(pdfjsFiles.length).toBeGreaterThan(0);
    for (const { url, status } of pdfjsFiles) expect(status, `${url} loads`).toBe(200);
    expect(egress.violations, EGRESS_MESSAGE).toEqual([]);
  });

  test("Excalidraw's fonts load from the app's own origin", async ({ page, baseURL }) => {
    const fontResponses: { url: string; status: number }[] = [];
    page.on("response", (response) => {
      if (response.url().includes(".woff2")) {
        fontResponses.push({ url: response.url(), status: response.status() });
      }
    });

    await openEditor(page);
    await selectTool(page, "text");
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("The canvas is not visible");
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);
    await page.keyboard.type("Fonts come from here");
    await page.keyboard.press("Escape");

    await expect.poll(() => fontResponses.length).toBeGreaterThan(0);
    await page.evaluate(() => document.fonts.ready);

    const origin = new URL(baseURL ?? "").origin;
    for (const { url, status } of fontResponses) {
      expect(url.startsWith(`${origin}/`), `${url} is served by the app`).toBe(true);
      expect(status, `${url} loads`).toBe(200);
    }
    // The canvas fonts are the copies taken from the pinned package at build time.
    expect(
      fontResponses.filter(({ url }) => url.startsWith(`${origin}/excalidraw-assets/fonts/`))
        .length,
    ).toBeGreaterThan(0);

    // The font the text was written in really is loaded, and no font face in the page points
    // anywhere but the app (the library's CDN fallback is stripped, see fontGuard.ts).
    const fonts = await page.evaluate(() =>
      [...document.fonts].map((face) => ({ family: face.family, status: face.status })),
    );
    expect(fonts.some((face) => face.status === "loaded")).toBe(true);
    expect(fonts.filter((face) => face.status === "error")).toEqual([]);
  });

  test("the guard catches an off-origin request", async ({ browser, baseURL }) => {
    // The app's CSP stops such requests before they are sent, so this test uses a context that
    // ignores the CSP to prove the network-level half of the guard.
    const context = await browser.newContext({ bypassCSP: true });
    try {
      const guard = await watchEgress(context, new URL(baseURL ?? "").origin);
      const page = await context.newPage();
      await page.goto("/");
      await page.evaluate(() =>
        fetch("https://egress-probe.invalid/collect", { mode: "no-cors" }).catch(() => undefined),
      );
      expect(guard.violations).toContain("request GET https://egress-probe.invalid/collect");
    } finally {
      await context.close();
    }
  });

  test("the guard catches an off-origin request that the CSP blocks", async ({ page, egress }) => {
    await openEditor(page);
    await page.evaluate(() =>
      fetch("https://egress-probe.invalid/collect", { mode: "no-cors" }).catch(() => undefined),
    );
    await expect.poll(() => egress.violations.length).toBeGreaterThan(0);
    const recorded = egress.takeViolations();
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toContain("csp connect-src blocked https://egress-probe.invalid");
  });

  test("the guard catches an off-origin WebSocket", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ bypassCSP: true });
    try {
      const guard = await watchEgress(context, new URL(baseURL ?? "").origin);
      const page = await context.newPage();
      await page.goto("/");
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            const socket = new WebSocket("wss://egress-probe.invalid/room");
            socket.onerror = () => resolve();
            socket.onclose = () => resolve();
          }),
      );
      expect(guard.violations.some((v) => v.includes("egress-probe.invalid"))).toBe(true);
    } finally {
      await context.close();
    }
  });

  test("the production page carries the Content Security Policy", async ({ page }) => {
    await page.goto("/");
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).toContain("frame-src 'none'");
    expect(csp).not.toMatch(/https?:\/\//);
  });
});
