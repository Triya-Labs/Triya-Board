import { ctrlClickRow, toast, undoFromToast } from "./explorer.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  leaveBoard,
  startAtHome,
  storedRows,
  treeOutline,
  treeRow,
} from "./home.ts";

/*
 * TREE-5 (REDESIGN.md §6.3): several items go to the Trash in one transaction, with the 30-day
 * period said in the confirmation and in the toast, and Undo restores them.
 */

test.describe("TREE-5: move many to the Trash, and undo it", () => {
  test("two folders at once: one confirmation, one toast with the 30 days, Undo restores both", async ({
    page,
  }, testInfo) => {
    const touch = testInfo.project.name === "webkit-ipad";
    await startAtHome(page);
    await createProject(page, { name: "Plant" });
    await createFolder(page, "project", "Plant", "Area 1");
    await createFolder(page, "project", "Plant", "Area 2");
    await createFolder(page, "project", "Plant", "Keep");
    await createBoard(page, "folder", "Area 1", { title: "Layout" });
    await leaveBoard(page);
    const whole = await treeOutline(page);

    if (touch) {
      await press(page, page.getByTestId("explorer-select"));
      await press(page, treeRow(page, "folder", "Area 1"));
      await press(page, treeRow(page, "folder", "Area 2"));
    } else {
      await ctrlClickRow(page, "folder", "Area 1");
      await ctrlClickRow(page, "folder", "Area 2");
    }
    await press(page, page.getByTestId("selection-trash"));
    const text = page.getByTestId("delete-text");
    await expect(text).toContainText(
      "This moves 2 folders to the Trash, with the 1 board in them.",
    );
    await expect(text).toContainText("restored from there for 30 days");
    await press(page, page.getByTestId("delete-dialog").getByTestId("confirm-ok"));

    await expect(toast(page)).toHaveText(
      /Moved 2 folders to the Trash\. They can be restored for 30 days\./,
    );
    await expect(treeRow(page, "folder", "Area 1")).toHaveCount(0);
    await expect(treeRow(page, "folder", "Area 2")).toHaveCount(0);
    // The Trash has them, one entry each.
    await expect(page.getByTestId("trash-count")).toHaveText("2");
    const entries = await storedRows(page, "trash");
    expect(entries.map((entry) => entry.label).sort()).toEqual(["Area 1", "Area 2"]);

    await undoFromToast(page, (target) => press(page, target));
    await expect.poll(() => treeOutline(page)).toEqual(whole);
    await expect(page.getByTestId("trash-count")).toHaveCount(0);
    expect(await storedRows(page, "trash")).toEqual([]);
  });
});
