import { boardPath, chooseFromMainMenu, drawShape, openEditor, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { createBoard, createProject, startAtHome } from "./home.ts";

/*
 * UI-5: the document island at the top left: Home, where the board lives, its number and title,
 * and its status with the save popover.
 */

const LONG_TITLE = "Ground floor general arrangement, north wing, with services and drainage";

const island = (page: import("@playwright/test").Page) => page.getByTestId("document-island");
const status = (page: import("@playwright/test").Page) => page.getByTestId("save-status");

test.describe("UI-5: the document island", () => {
  test("shows the breadcrumb, the number and the title; the title shortens and the number never does", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Pump station", prefix: "PS-" });
    await createBoard(page, "project", "Pump station", { title: LONG_TITLE });

    await expect(page.getByTestId("board-project")).toHaveText("Pump station");
    await expect(page.getByTestId("board-number")).toHaveText("PS-001");
    await expect(page.getByTestId("board-title")).toContainText(LONG_TITLE);
    // The full name is in the tooltip and is read out.
    await expect(page.getByTestId("board-title")).toHaveAttribute("title", `PS-001 ${LONG_TITLE}`);

    // At 1024 px the 70-character title is shortened, the number is whole, and the island ends
    // before Excalidraw's toolbar.
    // (An iPad on its side included: upright, the island has a row of its own and room to spare.)
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(island(page)).toHaveAttribute("data-fit", /compact|full/);
    await page.waitForTimeout(250);
    const number = page.getByTestId("board-number");
    expect(
      await number.evaluate((element) => element.scrollWidth <= element.clientWidth + 0.5),
    ).toBe(true);
    const title = page.getByTestId("board-title").locator(".tb-doc__title");
    expect(
      await title.evaluate((element) => element.scrollWidth > element.clientWidth),
      "the title is shortened",
    ).toBe(true);
    const islandBox = await island(page).boundingBox();
    const toolbar = await page.locator(".App-toolbar").boundingBox();
    if (!islandBox || !toolbar) throw new Error("Not on screen");
    // Upright, the island is in its own row below the canvas; otherwise it ends before the toolbar.
    if (islandBox.y < toolbar.y + toolbar.height) {
      expect(islandBox.x + islandBox.width).toBeLessThanOrEqual(toolbar.x);
    }
  });

  test("a board in Unfiled has no breadcrumb", async ({ page }) => {
    await openEditor(page);
    await expect(page.getByTestId("board-title")).toHaveText("Untitled sketch");
    await expect(page.getByTestId("board-project")).toHaveCount(0);
  });

  test("tapping the name opens Title and number; the title can be edited in place, Esc cancels", async ({
    page,
  }) => {
    await openEditor(page);
    await press(page, page.getByTestId("board-title"));
    await expect(page.getByTestId("rename-dialog")).toBeVisible();
    await press(page, page.getByTestId("rename-dialog").getByRole("button", { name: "Cancel" }));
    await expect(page.getByTestId("rename-dialog")).toHaveCount(0);

    // In place: a double-click with a mouse, the menu's Rename by touch.
    const hasTouch = await page.evaluate(() => navigator.maxTouchPoints > 0);
    const editInPlace = async () => {
      if (hasTouch) await chooseFromMainMenu(page, "rename-inline");
      else await page.getByTestId("board-title").dblclick();
      await expect(page.getByTestId("title-inline-edit")).toBeVisible();
      await expect(page.getByTestId("rename-dialog")).toHaveCount(0);
    };
    const field = page.getByTestId("title-inline-edit").getByRole("textbox");

    await editInPlace();
    await expect(field).toBeFocused();
    await field.fill("Discarded");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("title-inline-edit")).toHaveCount(0);
    await expect(page.getByTestId("board-title")).toHaveText("Untitled sketch");

    await editInPlace();
    await field.fill("Valve chamber");
    if (hasTouch) await page.getByTestId("inline-edit-keep").tap();
    else await page.keyboard.press("Enter");
    await expect(page.getByTestId("board-title")).toHaveText("Valve chamber");
    // Typing the name drew nothing: letters are tool shortcuts on the canvas.
    expect(await page.evaluate(() => window.__triyaCanvas?.getAppState().activeTool.type)).toBe(
      "selection",
    );

    await page.reload();
    await waitForCanvas(page);
    await expect(page.getByTestId("board-title")).toHaveText("Valve chamber");
  });

  test("the status goes Saving… then Saved, and its popover says where the board is kept", async ({
    page,
  }) => {
    await openEditor(page);
    await expect(status(page)).toHaveText("Saved");
    await expect(status(page)).toHaveAttribute("data-tone", "ok");
    // Saving shows while the draft is written; the debounce makes it visible for a moment.
    const seen: string[] = [];
    await page.exposeFunction("__noteStatus", (text: string) => seen.push(text));
    await page.evaluate(() => {
      const target = document.querySelector('[data-testid="save-status"]');
      if (!target) return;
      new MutationObserver(() => {
        (window as unknown as { __noteStatus: (text: string) => void }).__noteStatus(
          target.textContent ?? "",
        );
      }).observe(target, { subtree: true, characterData: true, childList: true });
    });
    await drawShape(page, "rectangle");
    await expect.poll(() => seen).toContain("Saving…");
    await expect(status(page)).toHaveText("Saved");

    await press(page, status(page));
    const popover = page.getByTestId("status-popover");
    await expect(popover).toBeVisible();
    await expect(popover).toContainText("Saved in this browser");
    await expect(popover.getByTestId("popover-backup-status")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);
    await expect(status(page)).toBeFocused();
  });

  test("a save that fails says Could not save, and Retry saves", async ({ page }) => {
    // Dexie binds IndexedDB's transaction() when the database opens, so the switch that refuses
    // writes is put in place before the app starts and turned on once the board is open.
    await page.addInitScript(() => {
      const original = IDBDatabase.prototype.transaction;
      const flags = window as unknown as { __refuseWrites?: boolean };
      IDBDatabase.prototype.transaction = function (
        this: IDBDatabase,
        ...args: Parameters<IDBDatabase["transaction"]>
      ) {
        if (flags.__refuseWrites && args[1] === "readwrite") {
          throw new DOMException("Refused by the test", "AbortError");
        }
        return original.apply(this, args);
      };
    });
    await openEditor(page);
    await page.evaluate(() => {
      (window as unknown as { __refuseWrites?: boolean }).__refuseWrites = true;
    });
    await drawShape(page, "rectangle");
    await expect(status(page)).toHaveText("Could not save", { timeout: 15_000 });
    await expect(status(page)).toHaveAttribute("data-tone", "danger");
    await expect(page.getByTestId("save-retry")).toBeVisible();

    // Writes come back with the press on Retry itself, before the app sees the click. Turned on
    // any earlier, any change on the canvas (WebKit scrolling the button into view is one) saves
    // the board by itself, and Retry is gone before it is pressed.
    await page.evaluate(() => {
      const flags = window as unknown as { __refuseWrites?: boolean };
      const allowOnRetry = (event: Event) => {
        if (!(event.target instanceof Element)) return;
        if (!event.target.closest('[data-testid="save-retry"]')) return;
        flags.__refuseWrites = false;
        document.removeEventListener("click", allowOnRetry, true);
      };
      document.addEventListener("click", allowOnRetry, true);
    });
    await press(page, page.getByTestId("save-retry"));
    await expect(status(page)).toHaveText("Saved");
    await expect(page.getByTestId("save-retry")).toHaveCount(0);
    await page.reload();
    await waitForCanvas(page);
    await expect
      .poll(() => page.evaluate(() => window.__triyaCanvas?.getElements().length))
      .toBe(1);
  });

  test("a second window says Read-only and can take over from the island", async ({
    page,
    context,
  }) => {
    await openEditor(page);
    const second = await context.newPage();
    await openEditor(second, boardPath(page));
    await expect(status(second)).toHaveText("Read-only");
    await expect(second.getByTestId("board-title")).toBeDisabled();
    await press(second, second.getByTestId("take-over"));
    await expect(second.getByTestId("editor")).toHaveAttribute("data-role", "editor");
    await expect(status(second)).toHaveText("Saved");
    await expect(status(page)).toHaveText("Read-only");
    await expect(page.getByTestId("take-over")).toBeVisible();
  });
});
