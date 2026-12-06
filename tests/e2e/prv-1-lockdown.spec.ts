import { drawShape, elementTypes, interactiveCanvas, openEditor, openMainMenu } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";

/**
 * PRV-1: share links, live rooms, AI features, the online library browser and web embeds are
 * removed. Each test proves one row of the lockdown table in ARCHITECTURE §4.3 from the UI.
 */
test.describe("PRV-1: removed Excalidraw features are not reachable", () => {
  test.beforeEach(async ({ page }) => {
    await openEditor(page);
  });

  test("the canvas menu offers only local actions", async ({ page }) => {
    await openMainMenu(page);
    const menu = page.getByTestId("dropdown-menu").first();
    const labels = (await menu.locator("button, a").allInnerTexts()).map(
      (text) => text.split("\n")[0]?.trim() ?? "",
    );
    expect(labels.filter((label) => label !== "")).toEqual([
      "Home",
      "Quick sketch",
      "Add a sheet…",
      "Fit a sheet around my content",
      "Insert PDF pages…",
      "Sheets",
      "Issue revision…",
      "Revisions",
      "Export PDF",
      "Rename board…",
      "Hand-drawn style",
      "Dark mode",
      "Export image...",
      "Find on canvas",
      "Help",
      "Reset the canvas",
    ]);
    // None of the stock entries that open, save, share or leave the app.
    for (const removed of [
      /^open$/i,
      /save to/i,
      /save as$/i,
      /^export$/i,
      /live collaboration/i,
      /share/i,
      /sign up/i,
      /excalidraw\+/i,
      /github|discord|follow us/i,
    ]) {
      await expect(menu.getByText(removed)).toHaveCount(0);
    }
    await expect(page.getByTestId("load-button")).toHaveCount(0);
    await expect(page.getByTestId("save-button")).toHaveCount(0);
    await expect(page.getByTestId("json-export-button")).toHaveCount(0);
  });

  test("there is no live collaboration control", async ({ page }) => {
    await expect(page.locator(".collab-button")).toHaveCount(0);
    await expect(page.getByTestId("collab-button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /share|collaborat/i })).toHaveCount(0);
    await expect(page.locator(".UserList")).toHaveCount(0);
  });

  test("there is no AI, text-to-diagram, Mermaid or web-embed tool", async ({ page }) => {
    await press(page, page.locator(".App-toolbar__extra-tools-trigger"));
    const dropdown = page.locator(".App-toolbar__extra-tools-dropdown");
    await expect(dropdown).toBeVisible();

    // What is left in "More tools" is local: frames and the laser pointer.
    await expect(dropdown.getByTestId("toolbar-frame")).toBeVisible();
    await expect(dropdown.getByTestId("toolbar-laser")).toBeVisible();

    for (const removed of [
      /web embed/i,
      /mermaid/i,
      /text to diagram/i,
      /wireframe/i,
      /generate/i,
      /\bAI\b/,
    ]) {
      await expect(dropdown.getByText(removed).filter({ visible: true })).toHaveCount(0);
    }
    await expect(dropdown.getByTestId("toolbar-embeddable").filter({ visible: true })).toHaveCount(
      0,
    );
    await expect(dropdown.getByTestId("toolbar-magicframe").filter({ visible: true })).toHaveCount(
      0,
    );
    await expect(page.locator(".ttd-dialog")).toHaveCount(0);
  });

  test("a pasted video link does not become an embed", async ({ page, browserName }) => {
    // Excalidraw pastes at the pointer, and only while the canvas has the focus.
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("The canvas is not visible");
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);

    await page.evaluate(() => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
      document.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
      );
    });
    // The link arrives as plain text. It must never become an embeddable element or an iframe.
    await expect
      .poll(() => elementTypes(page), { message: `paste handled on ${browserName}` })
      .toEqual(["text"]);
    await expect(page.locator("iframe")).toHaveCount(0);
  });

  test("the library panel has no online browser and no publish action", async ({ page }) => {
    // Put one item in the library so the per-item actions appear.
    await drawShape(page, "rectangle");
    await press(page, page.locator(".sidebar-trigger").first());
    const library = page.locator(".layer-ui__library");
    await expect(library).toBeVisible();
    await press(page, library.locator(".library-unit__pulse").first());
    const item = library.locator(
      ".library-unit__active .library-unit__dragger:not(.library-unit__pulse)",
    );
    await expect(item).toHaveCount(1);

    // "Browse libraries" would open libraries.excalidraw.com.
    await expect(page.locator(".library-menu-browse-button").filter({ visible: true })).toHaveCount(
      0,
    );
    await expect(page.getByRole("link", { name: /browse libraries/i })).toHaveCount(0);

    // Select the item, then open the library menu: "Publish" must not be offered.
    await item.click({ modifiers: ["Shift"] });
    await expect(library.locator(".library-unit--selected")).toHaveCount(1);
    await press(page, library.getByTestId("dropdown-menu-button"));
    const menu = library.getByTestId("dropdown-menu");
    await expect(menu.getByTestId("lib-dropdown--export")).toBeVisible();
    await expect(menu.getByText("Remove")).toBeVisible();
    await expect(menu.getByText(/publish/i).filter({ visible: true })).toHaveCount(0);
    await expect(page.locator(".publish-library")).toHaveCount(0);
  });

  test("stock open and save shortcuts do nothing", async ({ page }) => {
    // Chromium offers the file pickers Excalidraw would use; record any attempt to open one.
    await page.evaluate(() => {
      const calls: string[] = [];
      const record = (name: string) => () => {
        calls.push(name);
        return Promise.reject(new DOMException("blocked by test", "AbortError"));
      };
      Object.assign(window, {
        __pickerCalls: calls,
        showOpenFilePicker: record("open"),
        showSaveFilePicker: record("save"),
      });
    });
    const fileChoosers: string[] = [];
    page.on("filechooser", () => fileChoosers.push("filechooser"));
    const downloads: string[] = [];
    page.on("download", (download) => downloads.push(download.suggestedFilename()));

    await drawShape(page, "rectangle");
    await page.keyboard.press("ControlOrMeta+o");
    await page.keyboard.press("ControlOrMeta+s");
    // Give a wrongly enabled action the chance to act before checking that nothing happened.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

    expect(
      await page.evaluate(() => (window as unknown as { __pickerCalls: string[] }).__pickerCalls),
    ).toEqual([]);
    expect(fileChoosers).toEqual([]);
    expect(downloads).toEqual([]);
    expect(await elementTypes(page)).toEqual(["rectangle"]);
  });
});
