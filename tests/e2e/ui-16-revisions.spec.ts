import { openEditor } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  boardWithSheet,
  changeDrawing,
  closeRevisionList,
  downloadFrom,
  draftBanner,
  issueRevision,
  listedLabels,
  openRevisionActions,
  openRevisionList,
  revisionAction,
  revisionRow,
  storedBlob,
  storedRevisions,
} from "./revisions.ts";

/*
 * UI-16: the Revisions tab reads as a history. "Working draft" first, with where it stands and
 * Issue revision…; then one row per revision with its label, date, sheet count and change note,
 * "Download issued PDF", "Open", and a menu with the rest. The island's Draft word opens it.
 */

test.describe("UI-16: the Revisions tab", () => {
  test("lists label, date, sheet count and note; Download issued PDF saves the stored PDF byte for byte", async ({
    page,
  }) => {
    await openEditor(page);
    await boardWithSheet(page);
    const tab = await openRevisionList(page);
    const working = tab.getByTestId("working-draft");
    await expect(working).toHaveAttribute("data-state", "never");
    await expect(working.getByTestId("revision-state")).toHaveText("Not issued yet");
    await expect(tab.getByTestId("revision-history-empty")).toBeVisible();

    const a = await issueRevision(page, { description: "For review", date: "2026-12-01" });
    await expect(working).toHaveAttribute("data-state", "issued");
    await expect(working.getByTestId("revision-state")).toHaveText("No changes since Rev A");
    await expect(tab.getByTestId("revision-export")).toHaveText("Download issued PDF");

    const row = revisionRow(page, "A");
    await expect(row.getByTestId("revision-date")).toHaveText("2026-12-01");
    await expect(row.getByTestId("revision-sheets")).toHaveText("1 sheet");
    await expect(row.getByTestId("revision-description")).toHaveText("For review");
    const file = await downloadFrom(page, () => press(page, row.getByTestId("revision-download")));
    expect(file.fileName).toBe("Rev A Untitled sketch.pdf");
    expect(file.bytes.equals(await storedBlob(page, a.pdfBlob))).toBe(true);

    // A change makes it a draft again, and the newest revision is listed first.
    await changeDrawing(page);
    const again = await openRevisionList(page);
    const draft = again.getByTestId("working-draft");
    await expect(draft).toHaveAttribute("data-state", "changed");
    await expect(draft.getByTestId("revision-state")).toHaveText("Draft · since Rev A");
    await expect(again.getByTestId("revision-export")).toHaveText("Download draft PDF");
    await issueRevision(page);
    expect(await listedLabels(page)).toEqual(["B", "A"]);

    // The latest has Withdraw in its menu, with the restore choices; an older one has not.
    const latest = await openRevisionActions(page, "B");
    await expect(latest.getByRole("menuitem")).toHaveText([
      "Correct the change note…",
      "Restore into this board…",
      "Open as a new board",
      "Withdraw…",
    ]);
    await page.keyboard.press("Escape");
    await expect(latest).toHaveCount(0);
    const older = await openRevisionActions(page, "A");
    await expect(older.getByTestId("menu-revision-withdraw")).toHaveCount(0);
    await page.keyboard.press("Escape");
  });

  test("the island's Draft word opens the revisions", async ({ page }) => {
    await openEditor(page);
    await boardWithSheet(page);
    await issueRevision(page);
    await closeRevisionList(page);
    await changeDrawing(page);
    await expect(draftBanner(page)).toHaveText("Draft · since Rev A");
    await expect(draftBanner(page)).toHaveAccessibleName("Draft · since Rev A. Revisions");
    await press(page, draftBanner(page));
    await expect(page.getByTestId("revision-panel")).toBeVisible();
    await expect(page.getByTestId("status-popover")).toHaveCount(0);
  });

  test("withdrawing says the Trash keeps it for 30 days, and Undo brings it back", async ({
    page,
  }) => {
    await openEditor(page);
    await boardWithSheet(page);
    await issueRevision(page);
    await changeDrawing(page);
    await issueRevision(page);

    await revisionAction(page, "B", "withdraw");
    const dialog = page.getByTestId("withdraw-dialog");
    await expect(dialog).toContainText("stay for 30 days");
    await press(page, dialog.getByTestId("confirm-ok"));
    await expect.poll(() => listedLabels(page)).toEqual(["A"]);

    const notice = page.getByTestId("notice").filter({ hasText: "Rev B moved to the Trash" });
    await expect(notice).toContainText("30 days");
    await press(page, notice.getByTestId("notice-action"));
    // The tap on the message closes the dock, as any tap outside it does (UI-11).
    await openRevisionList(page);
    await expect.poll(() => listedLabels(page)).toEqual(["B", "A"]);
    expect((await storedRevisions(page)).map((revision) => revision.trashedAt)).toEqual([
      null,
      null,
    ]);
  });
});
