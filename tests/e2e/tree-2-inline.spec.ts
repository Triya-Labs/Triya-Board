import { waitForCanvas } from "./canvas.ts";
import { focusedRow, tabTo } from "./explorer.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createFolder,
  createProject,
  gotoHome,
  keepInlineName,
  leaveBoard,
  newItemField,
  rowAction,
  startAtHome,
  treeOutline,
  treeRow,
} from "./home.ts";
import { touchOnly } from "./touch.ts";

/*
 * TREE-2 (REDESIGN.md §6.2): new projects, folders and boards are named in place, and renamed in
 * place, by keyboard alone and by touch alone.
 */

const NESTED = [
  "Unfiled",
  "  Untitled sketch",
  "Pump Station",
  "  [Sketches]",
  "    [Piping]",
  "      Flange",
];

test.describe("TREE-2: inline create and rename", () => {
  test("project → folder → sub-folder → board by keyboard only; intact after a reload", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "webkit-ipad", "The keyboard walk is for a desktop");
    await startAtHome(page);

    await tabTo(page, page.getByTestId("new-project"));
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("project-name")).toBeFocused();
    await page.keyboard.type("Pump Station");
    await page.keyboard.press("Enter");
    // The new project has the keyboard, ready for what goes in it.
    await expect.poll(() => focusedRow(page)).toBe("project:Pump Station");

    // Shift+F10 opens the row menu; New folder is the second item.
    await page.keyboard.press("Shift+F10");
    await expect(page.getByTestId("tree-menu")).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(newItemField(page)).toBeFocused();
    await page.keyboard.type("Sketches");
    await page.keyboard.press("Enter");
    // The keyboard stays on the place the folder went into, so the next New makes another
    // beside it (D-048); the new folder is the row below. The place has the keyboard from the
    // moment Enter is pressed, before the folder is stored and drawn, so wait for both (its
    // notice comes once it is stored) before moving down.
    await expect(page.getByTestId("notices")).toContainText("Folder “Sketches” created");
    await expect(treeRow(page, "folder", "Sketches")).toBeVisible();
    await expect.poll(() => focusedRow(page)).toBe("project:Pump Station");
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => focusedRow(page)).toBe("folder:Sketches");

    await page.keyboard.press("Shift+F10");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Piping");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("notices")).toContainText("Folder “Piping” created");
    await expect(treeRow(page, "folder", "Piping")).toBeVisible();
    await expect.poll(() => focusedRow(page)).toBe("folder:Sketches");
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => focusedRow(page)).toBe("folder:Piping");

    // New board is the first item. The board opens once it is named.
    await page.keyboard.press("Shift+F10");
    await page.keyboard.press("Enter");
    await expect(newItemField(page)).toBeFocused();
    await page.keyboard.type("Flange");
    await page.keyboard.press("Enter");
    await waitForCanvas(page);
    await expect(page.getByTestId("board-title")).toHaveText("Flange");

    await gotoHome(page);
    await expect.poll(() => treeOutline(page)).toEqual(NESTED);
    await page.reload();
    await expect(page.getByTestId("home")).toBeVisible();
    await expect.poll(() => treeOutline(page)).toEqual(NESTED);
  });

  test("project → folder → sub-folder → board by touch only; intact after a reload", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "webkit-ipad", "Touch only is the iPad's way");
    const forbidden = await touchOnly(page);
    await startAtHome(page);
    await createProject(page, { name: "Pump Station" });
    await createFolder(page, "project", "Pump Station", "Sketches");
    await createFolder(page, "folder", "Sketches", "Piping");
    await rowAction(page, "folder", "Piping", "new-board");
    await keepInlineName(page, newItemField(page), "Flange");
    await waitForCanvas(page);
    await leaveBoard(page);

    await expect.poll(() => treeOutline(page)).toEqual(NESTED);
    await page.reload();
    await expect(page.getByTestId("home")).toBeVisible();
    await expect.poll(() => treeOutline(page)).toEqual(NESTED);
    expect((await forbidden()).keys).toEqual([]);
  });

  test("rename by F2 and by the row menu; Escape cancels; a sibling folder's name is refused", async ({
    page,
  }, testInfo) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant" });
    await createFolder(page, "project", "Plant", "Area 1");
    await createFolder(page, "project", "Plant", "Area 2");
    const renameField = page.getByTestId("tree-rename-field").getByTestId("inline-edit-input");

    // By the row menu, for touch and mouse alike.
    await rowAction(page, "folder", "Area 2", "rename");
    await expect(renameField).toHaveValue("Area 2");
    // A folder of that name is there already (without regard to case): refused, and said why.
    await renameField.fill("area 1");
    await press(page, page.getByTestId("inline-edit-keep"));
    await expect(page.getByTestId("inline-edit-problem")).toHaveText(
      "There is already a folder called “area 1” here.",
    );
    await keepInlineName(page, renameField, "Area 3");
    await expect(treeRow(page, "folder", "Area 3")).toBeVisible();
    await expect(treeRow(page, "folder", "Area 2")).toHaveCount(0);

    // A new folder's name is checked the same way.
    await rowAction(page, "project", "Plant", "new-folder");
    await newItemField(page).fill("AREA 3");
    await press(page, page.getByTestId("inline-edit-keep"));
    await expect(page.getByTestId("inline-edit-problem")).toContainText("already a folder");
    await press(page, page.getByTestId("inline-edit-cancel"));
    await expect(page.getByTestId("tree-new")).toHaveCount(0);

    if (testInfo.project.name === "webkit-ipad") return;
    // F2 on the focused row; Escape leaves the name as it was.
    await treeRow(page, "folder", "Area 1").click();
    await page.keyboard.press("F2");
    await expect(renameField).toBeFocused();
    await page.keyboard.type("Changed");
    await page.keyboard.press("Escape");
    await expect(renameField).toHaveCount(0);
    await expect(treeRow(page, "folder", "Area 1")).toBeVisible();
    await expect.poll(() => focusedRow(page)).toBe("folder:Area 1");
    await page.keyboard.press("F2");
    await page.keyboard.type("Intake");
    await page.keyboard.press("Enter");
    await expect(treeRow(page, "folder", "Intake")).toBeVisible();
    await gotoHome(page);
    await expect(treeRow(page, "folder", "Intake")).toBeVisible();
  });

  test("a new project needs only a name; its drawing defaults show a live sample", async ({
    page,
  }) => {
    await startAtHome(page);
    await press(page, page.getByTestId("new-project"));
    const dialog = page.getByTestId("project-dialog");
    // The name comes first and has the keyboard.
    await expect(page.getByTestId("project-name")).toBeFocused();
    await expect(page.getByTestId("project-defaults-summary")).toContainText("No numbers");
    await expect(page.getByTestId("sample-number")).toHaveText("—");
    await expect(page.getByTestId("sample-revision")).toHaveText("Rev A");
    await expect(page.getByTestId("sample-strip")).toHaveText("Minimal");

    // The sample follows what is typed and chosen.
    await page.getByTestId("project-prefix").fill("SK-");
    await expect(page.getByTestId("sample-number")).toHaveText("SK-001");
    await expect(page.getByTestId("project-defaults-summary")).toContainText("Numbers SK-001");
    await press(page, page.getByTestId("scheme-p-numbers"));
    await expect(page.getByTestId("sample-revision")).toHaveText("Rev P1");
    await press(page, page.getByTestId("project-strip-none"));
    await expect(page.getByTestId("sample-strip")).toHaveText("None");
    await expect(page.getByTestId("project-defaults-summary")).toContainText("no title strip");
    // Custom labels are checked beside the field.
    await press(page, page.getByTestId("scheme-custom"));
    await expect(page.getByTestId("custom-labels-problem")).toHaveText("Type at least one label.");
    await page.getByTestId("project-custom-labels").fill("IFR, IFC");
    await expect(page.getByTestId("custom-labels-problem")).toHaveCount(0);
    await expect(page.getByTestId("sample-revision")).toHaveText("Rev IFR");
    await press(page, dialog.getByRole("button", { name: "Cancel", exact: true }));
    await expect(dialog).toHaveCount(0);

    // Only a name.
    await press(page, page.getByTestId("new-project"));
    await page.getByTestId("project-name").fill("Quarry");
    await press(page, page.getByTestId("project-save"));
    await expect(treeRow(page, "project", "Quarry")).toBeVisible();

    // Each project has a visible New board, which shows where it goes and its number.
    await createProject(page, { name: "Sketches", prefix: "SK-" });
    await press(page, treeRow(page, "project", "Sketches").getByTestId("tree-new-board"));
    await expect(page.getByTestId("new-board-number")).toHaveText("SK-001");
    await expect(page.getByTestId("new-board-hint")).toHaveText(
      "SK-001 is the next free number · in Sketches",
    );
    await press(page, page.getByTestId("inline-edit-cancel"));
    await expect(page.getByTestId("tree-new")).toHaveCount(0);
  });
});

test.describe("TREE-7: the row menu", () => {
  test("opens by right-click on a desktop and by a long press of a finger on the iPad", async ({
    page,
  }, testInfo) => {
    await startAtHome(page);
    const row = treeRow(page, "board", "Untitled sketch");
    const menu = page.getByTestId("tree-menu");
    if (testInfo.project.name === "webkit-ipad") {
      // A finger held still on the row, then lifted. Pointer events, as iPad Safari sends them.
      const box = await row.boundingBox();
      if (!box) throw new Error("The row is not on screen");
      const at = { clientX: box.x + 40, clientY: box.y + box.height / 2 };
      const touch = { ...at, pointerType: "touch", isPrimary: true, pointerId: 7, bubbles: true };
      await row.dispatchEvent("pointerdown", touch);
      await expect(menu).toBeVisible();
      await row.dispatchEvent("pointerup", touch);
      await expect(menu.getByTestId("menu-rename")).toBeVisible();
      await press(page, menu.getByTestId("menu-rename"));
      await expect(page.getByTestId("tree-rename-field")).toBeVisible();
      await press(page, page.getByTestId("inline-edit-cancel"));
      // The next tap is an ordinary tap again: it opens the board.
      await press(page, row.getByTestId("tree-link"));
      await waitForCanvas(page);
      return;
    }
    await row.click({ button: "right" });
    await expect(menu).toBeVisible();
    await expect(menu.getByTestId("menu-open")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  });
});
