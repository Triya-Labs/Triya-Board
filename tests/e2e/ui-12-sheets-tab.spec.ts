import type { Locator } from "@playwright/test";
import { drawShape, openEditor } from "./canvas.ts";
import { closeDock, dock, dockTab, openDockTab } from "./dock.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  paperDialog,
  placeSheet,
  sheetListRows,
  sheetRow,
  sheetsOnCanvas,
  waitForStoredSheets,
} from "./sheets.ts";
import { authorDialog } from "./strip.ts";
import { VIEWPORTS } from "./ui.ts";

/*
 * UI-12 (Phase 15): the Sheets tab is the one place for sheets: Add sheet and Fit to drawing on
 * top, the list with paper chips, a drag handle and up/down buttons, the title strip with its
 * source, and the author line as it prints. UI-14: its choices are radio groups, and nothing in
 * the dock or its dialogs is cut off.
 */

/** The checked option of a radio group, found by its accessible name. */
async function checked(group: Locator): Promise<string | null> {
  return group.getByRole("radio", { checked: true }).textContent();
}

test.describe("UI-12: the Sheets tab", () => {
  test("Fit to drawing is disabled on an empty board with its reason, and works on a drawn one", async ({
    page,
  }) => {
    await openEditor(page);
    await openDockTab(page, "sheets");
    await expect(page.getByTestId("sheet-fit")).toBeDisabled();
    await expect(page.getByTestId("sheet-fit-reason")).toBeVisible();
    await expect(page.getByTestId("sheet-list-empty")).toBeVisible();
    await closeDock(page);

    await drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 });
    await openDockTab(page, "sheets");
    await expect(page.getByTestId("sheet-fit")).toBeEnabled();
    await expect(page.getByTestId("sheet-fit-reason")).toHaveCount(0);
    await press(page, page.getByTestId("sheet-fit"));
    await expect.poll(async () => (await sheetsOnCanvas(page)).length).toBe(1);
    await expect(dockTab(page, "sheets")).toContainText("Sheets (1)");
    await expect(page.getByTestId("sheet-item")).toHaveCount(1);
  });

  test("paper size and orientation are radio groups, with a picture and live sizes", async ({
    page,
  }) => {
    await openEditor(page);
    await openDockTab(page, "sheets");
    await press(page, page.getByTestId("sheet-add"));
    const dialog = paperDialog(page);
    await expect(dialog).toBeVisible();
    const sizes = dialog.getByRole("radiogroup", { name: "Paper size" });
    const orientation = dialog.getByRole("radiogroup", { name: "Orientation" });
    await expect(sizes.getByRole("radio")).toHaveCount(5);
    await expect(orientation.getByRole("radio")).toHaveCount(2);
    expect(await checked(sizes)).toContain("A3");
    expect(await checked(orientation)).toBe("Landscape");
    await expect(dialog.getByTestId("paper-picture-size")).toHaveText("A3 landscape, 420 × 297 mm");

    // The sizes follow the orientation, as does the picture.
    await press(page, dialog.getByTestId("paper-orientation-portrait"));
    await expect(dialog.getByTestId("paper-size-A4")).toContainText("210 × 297 mm");
    await press(page, dialog.getByTestId("paper-size-Letter"));
    await expect(dialog.getByTestId("paper-picture-size")).toHaveText(
      "Letter portrait, 8.5 × 11 in",
    );
    const picture = await dialog.locator(".tb-paper__sheet").evaluate((rect) => ({
      width: Number(rect.getAttribute("width")),
      height: Number(rect.getAttribute("height")),
    }));
    expect(picture.height).toBeGreaterThan(picture.width);

    // Arrow keys move the choice, as in any radio group.
    await dialog.getByTestId("paper-size-Letter").focus();
    await page.keyboard.press("ArrowDown");
    expect(await checked(sizes)).toContain("Tabloid");
    await press(page, page.getByTestId("paper-cancel"));
    await expect(dialog).toHaveCount(0);
  });

  test("a sheet's paper chip opens the chooser for that sheet", async ({ page }) => {
    await openEditor(page);
    await placeSheet(page, { size: "A4", orientation: "portrait" });
    await openDockTab(page, "sheets");
    const chip = sheetRow(page, 1).getByTestId("sheet-change");
    await expect(chip).toContainText("A4 · P");
    await press(page, chip);
    await expect(paperDialog(page)).toBeVisible();
    await press(page, paperDialog(page).getByTestId("paper-size-A2"));
    await press(page, paperDialog(page).getByTestId("paper-confirm"));
    await expect(chip).toContainText("A2 · P");
  });

  test("the list reorders by the up and down buttons and by the drag handle", async ({
    page,
  }, testInfo) => {
    await openEditor(page);
    await placeSheet(page, { size: "A4", orientation: "portrait" });
    await placeSheet(page, { size: "A3", orientation: "landscape" });
    await placeSheet(page, { size: "A2", orientation: "landscape" });
    await waitForStoredSheets(page, [
      "Sheet 1 — A4 portrait",
      "Sheet 2 — A3 landscape",
      "Sheet 3 — A2 landscape",
    ]);
    await openDockTab(page, "sheets");
    await press(page, sheetRow(page, 3).getByTestId("sheet-up"));
    await expect
      .poll(() => sheetListRows(page))
      .toEqual(["1 A4 portrait", "2 A2 landscape", "3 A3 landscape"]);

    // The handle: hold the first row's handle and drop it below the last row.
    const handle = sheetRow(page, 1).getByTestId("sheet-handle");
    const from = await handle.boundingBox();
    const last = await sheetRow(page, 3).boundingBox();
    if (!from || !last) throw new Error("The list is not on screen");
    const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    const end = { x: start.x, y: last.y + last.height * 0.8 };
    if (testInfo.project.name === "webkit-ipad") {
      await dragByTouch(handle, start, end);
    } else {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      for (let step = 1; step <= 8; step += 1) {
        await page.mouse.move(start.x, start.y + ((end.y - start.y) * step) / 8);
      }
      await page.mouse.up();
    }
    await expect
      .poll(() => sheetListRows(page))
      .toEqual(["1 A2 landscape", "2 A3 landscape", "3 A4 portrait"]);
  });

  test("the strip shows where it comes from, and the author line as it prints", async ({
    page,
  }) => {
    await openEditor(page);
    await placeSheet(page, undefined, { authorPrompt: "leave" });
    await expect(authorDialog(page)).toBeVisible();
    await page.getByTestId("author-name").fill("S. Patil");
    await expect(page.getByTestId("author-preview")).toContainText("Drawn by: S. Patil");
    await press(page, page.getByTestId("author-save"));
    await expect(authorDialog(page)).toHaveCount(0);

    await openDockTab(page, "sheets");
    const strip = dock(page).getByRole("radiogroup", { name: "Title strip on every sheet" });
    await expect(strip.getByRole("radio")).toHaveCount(3);
    await expect(page.getByTestId("strip-source")).toHaveText("Project default · Minimal");
    await expect(page.getByTestId("strip-use-project")).toHaveCount(0);
    await expect(page.getByTestId("strip-author-line")).toHaveText("Drawn by: S. Patil");

    // Choosing another strip overrides the default for this board; Reset follows it again.
    await press(page, page.getByTestId("strip-minimal-with-revisions"));
    await expect(page.getByTestId("strip-source")).toContainText(
      "Chosen for this board · project default is Minimal",
    );
    await press(page, page.getByTestId("strip-use-project"));
    await expect(page.getByTestId("strip-source")).toHaveText("Project default · Minimal");
    await expect(page.getByTestId("strip-variant")).toHaveAttribute("data-variant", "minimal");
  });
});

/** Drags by one finger, as an iPad does, with touch pointer events on the handle. */
async function dragByTouch(
  handle: Locator,
  start: { x: number; y: number },
  end: { x: number; y: number },
): Promise<void> {
  const fire = (type: string, at: { x: number; y: number }) =>
    handle.dispatchEvent(type, {
      pointerId: 7,
      pointerType: "touch",
      isPrimary: true,
      clientX: at.x,
      clientY: at.y,
      bubbles: true,
    });
  await fire("pointerdown", start);
  for (let step = 1; step <= 8; step += 1) {
    await fire("pointermove", { x: start.x, y: start.y + ((end.y - start.y) * step) / 8 });
  }
  await fire("pointerup", end);
}

/** Labels in `scope` whose text is cut off: wider than the box that shows it. */
async function cutOff(scope: Locator): Promise<string[]> {
  return scope.evaluateAll((roots) =>
    roots.flatMap((root) =>
      [
        ...root.querySelectorAll<HTMLElement>(
          "button, label, h2, h3, [role=radio], [role=tab], span, p, figcaption",
        ),
      ]
        .filter((element) => element.offsetParent !== null && element.children.length === 0)
        // Visually hidden names for assistive tech are 1 px boxes on purpose.
        .filter((element) => element.clientWidth > 1 && element.clientHeight > 1)
        .filter((element) => {
          const style = getComputedStyle(element);
          // A caption clamped to two lines on purpose carries its full name as a tooltip.
          if (style.webkitLineClamp !== "none" && element.title) return false;
          return (
            element.scrollWidth > element.clientWidth + 1 ||
            element.scrollHeight > element.clientHeight + 1
          );
        })
        .filter((element) => getComputedStyle(element).overflow !== "visible")
        .map((element) => element.textContent?.trim() ?? ""),
    ),
  );
}

test.describe("UI-14: nothing in the dock or its dialogs is cut off", () => {
  for (const viewport of VIEWPORTS) {
    test(`every tab and the paper dialog at ${viewport.name}`, async ({ page }, testInfo) => {
      test.skip(
        testInfo.project.name === "webkit-ipad" && !viewport.ipad,
        "Desktop sizes are checked with a mouse",
      );
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await openEditor(page);
      await placeSheet(page, { size: "Tabloid", orientation: "landscape" });
      for (const tab of ["library", "sheets", "revisions"] as const) {
        await openDockTab(page, tab);
        await expect(dock(page).locator(`[data-dock-panel="${tab}"]`)).toBeVisible();
        expect(await cutOff(dock(page)), tab).toEqual([]);
      }
      await press(page, dockTab(page, "sheets"));
      await press(page, page.getByTestId("sheet-add"));
      await expect(paperDialog(page)).toBeVisible();
      expect(await cutOff(paperDialog(page)), "paper dialog").toEqual([]);
      await press(page, page.getByTestId("paper-cancel"));
      await press(page, page.getByTestId("strip-author"));
      await expect(page.getByTestId("author-dialog")).toBeVisible();
      expect(await cutOff(page.getByTestId("author-dialog")), "author dialog").toEqual([]);
    });
  }
});
