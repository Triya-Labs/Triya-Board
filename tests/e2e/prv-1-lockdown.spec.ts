import {
  drawShape,
  dropFiles,
  elementTypes,
  interactiveCanvas,
  openEditor,
  openMainMenu,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  addSelection,
  EXCALIDRAW_MADE_LIBRARY,
  libraryItem,
  libraryPanel,
  openLibrary,
} from "./library.ts";

/**
 * PRV-1: share links, live rooms, AI features, the online library browser and web embeds are
 * removed. Each test proves one row of the lockdown table in ARCHITECTURE §4.3 from the UI.
 */
test.describe("PRV-1: removed Excalidraw features are not reachable", () => {
  test.beforeEach(async ({ page }) => {
    await openEditor(page);
  });

  test("the canvas menu offers only local actions", async ({ page }) => {
    // Whether a build has "Report bugs" depends on the address it was built with (PRV-3, the
    // VITE_FEEDBACK_EMAIL variable). The menu is checked as a build with an address shows it, so
    // the result does not depend on how the repository's variables are set.
    await page.addInitScript(() => {
      (window as unknown as { __triyaFeedbackEmail: string }).__triyaFeedbackEmail =
        "feedback@example.com";
    });
    await page.reload();
    await waitForCanvas(page);
    await openMainMenu(page);
    const menu = page.getByTestId("dropdown-menu").first();
    const labels = (await menu.locator("button, a").allInnerTexts()).map(
      (text) => text.split("\n")[0]?.trim() ?? "",
    );
    expect(labels.filter((label) => label !== "")).toEqual([
      // Board
      "Home",
      "Quick sketch",
      "Explorer",
      "Go to a board…",
      "Rename",
      "Title and number…",
      // Insert
      "Sheets (0)",
      "Insert PDF pages…",
      // Output
      "Download draft PDF",
      "Issue revision…",
      "Revisions",
      "Export image...",
      // View
      "Hand-drawn style",
      "Dark mode",
      "Find on canvas",
      // Help: Triya Board's own first, Excalidraw's shortcuts for reference (HELP-2)
      "Triya Board help",
      "Keyboard shortcuts",
      "Report bugs",
      "About Triya Board",
    ]);
    // "Reset the canvas" wipes a draft outside the Trash, so it is not offered (UI-8, Q7).
    await expect(menu.getByText("Reset the canvas")).toHaveCount(0);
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
    // The library is the app's own panel (ARCHITECTURE §10.5). Put one item in it so every
    // per-item action is there to be looked at.
    await drawShape(page, "rectangle");
    const panel = await openLibrary(page);
    await addSelection(page, "Untitled item");
    await press(page, libraryItem(page, "mine", "Untitled item").getByTestId("library-more"));
    await expect(page.getByTestId("action-sheet")).toBeVisible();
    // Nothing on the panel or on an item's actions publishes or browses.
    await expect(page.getByText(/publish/i).filter({ visible: true })).toHaveCount(0);
    await press(page, page.getByTestId("action-close"));
    await expect(panel.getByText(/browse|publish/i)).toHaveCount(0);

    // "Browse libraries" would open libraries.excalidraw.com; "Publish" sends items to it.
    // Excalidraw's own library tab, which holds both, is never shown, and has no trigger.
    await expect(page.locator(".library-menu-browse-button").filter({ visible: true })).toHaveCount(
      0,
    );
    await expect(page.getByRole("link", { name: /browse libraries/i })).toHaveCount(0);
    await expect(page.locator(".publish-library")).toHaveCount(0);
    await expect(page.locator(".layer-ui__library")).toHaveCount(0);
    await expect(
      page.locator('.sidebar-triggers [id$="-trigger-library"]').filter({ visible: true }),
    ).toHaveCount(0);
  });

  test("when Excalidraw opens its own library tab, the app's panel is shown instead", async ({
    page,
  }) => {
    // A library file dropped on the canvas makes Excalidraw open its own library tab.
    await dropFiles(page, interactiveCanvas(page), [
      { name: EXCALIDRAW_MADE_LIBRARY.name, mimeType: "", bytes: EXCALIDRAW_MADE_LIBRARY.buffer },
    ]);
    await expect(libraryPanel(page)).toBeVisible();
    await expect(page.locator(".layer-ui__library")).toHaveCount(0);
    await expect(page.locator(".library-menu-browse-button").filter({ visible: true })).toHaveCount(
      0,
    );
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
