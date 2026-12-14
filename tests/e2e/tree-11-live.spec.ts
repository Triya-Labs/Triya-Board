import { expect, test } from "./fixtures.ts";
import { createFolder, createProject, deleteRow, gotoHome, startAtHome, treeRow } from "./home.ts";

/*
 * TREE-11 (REDESIGN.md §6.11): a change made in another window shows in this one while it is on
 * screen, without a reload.
 */

test.describe("TREE-11: the tree follows changes from another window", () => {
  test("a project and folder made in a second window appear, and a delete there disappears", async ({
    page,
    context,
  }) => {
    await startAtHome(page);
    // A mark on this document: it would be gone after a reload.
    await page.evaluate(() => {
      (window as unknown as { liveMark?: boolean }).liveMark = true;
    });

    const other = await context.newPage();
    await gotoHome(other);
    await createProject(other, { name: "Second Window" });
    await expect(treeRow(page, "project", "Second Window")).toBeVisible();

    await createFolder(other, "project", "Second Window", "Made Elsewhere");
    await expect(treeRow(page, "folder", "Made Elsewhere")).toBeVisible();

    await deleteRow(other, "folder", "Made Elsewhere");
    await expect(treeRow(page, "folder", "Made Elsewhere")).toHaveCount(0);
    await other.close();

    // The first window never reloaded: it is the same document all along.
    expect(await page.evaluate(() => (window as unknown as { liveMark?: boolean }).liveMark)).toBe(
      true,
    );
  });
});
