import {
  backUpEverything,
  expectBackupState,
  mockStorageEstimate,
  openBackupDialog,
  storageMeter,
  withoutSavePicker,
} from "./backup.ts";
import {
  andWaitForSave,
  chooseFromPdfMenu,
  drawShape,
  openEditor,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { gotoHome } from "./home.ts";
import {
  chooseMode,
  choosePages,
  insertDialog,
  openInsertDialog,
  openPdfInDialog,
  PAGE,
  samplePdf,
} from "./pdfInsert.ts";
import {
  boardWithSheet,
  closeRevisionList,
  fillIssueDetails,
  openRevisionList,
  previewDialog,
  previewShown,
  storedRevisions,
} from "./revisions.ts";

/**
 * STO-5: the storage meter beside the backup status warns at 70 % of the quota. At 90 % new PDF
 * inserts and new revisions are refused with "Empty Trash" as the first remedy, while drawing,
 * export and backup keep working. Without an estimate the meter shows usage only.
 */

const GB = 1_000_000_000;

test.describe("STO-5: storage meter and limits", () => {
  test.beforeEach(async ({ page }) => {
    await withoutSavePicker(page);
  });

  test("warns at 70 %", async ({ page }) => {
    await mockStorageEstimate(page, { usage: 0.72 * GB, quota: GB });
    await openEditor(page);
    await expect(storageMeter(page)).toHaveAttribute("data-level", "warning");
    await expect(storageMeter(page)).toContainText("72 %");
    await openBackupDialog(page);
    await expect(page.getByTestId("storage-warning")).toContainText("Storage is filling up");

    // Below the warning the meter is quiet.
    await mockStorageEstimate(page, { usage: 0.2 * GB, quota: GB });
    await gotoHome(page);
    await expect(storageMeter(page)).toHaveAttribute("data-level", "ok");
    await expect(storageMeter(page)).toContainText("20 %");
  });

  test("at 90 % refuses PDF inserts and revisions with Empty Trash first; drawing, export and backup still work", async ({
    page,
  }) => {
    await openEditor(page);
    await boardWithSheet(page);
    await mockStorageEstimate(page, { usage: 0.93 * GB, quota: GB });
    // The meter is read again after the next save.
    await andWaitForSave(page, () =>
      drawShape(page, "ellipse", { x: 0.3, y: 0.3 }, { x: 0.36, y: 0.36 }),
    );
    await expect(storageMeter(page)).toHaveAttribute("data-level", "critical");

    const refusal = page.getByTestId("storage-full-dialog");
    const expectRefusal = async (what: string) => {
      await expect(refusal).toBeVisible();
      await expect(page.getByTestId("storage-full-text")).toContainText(`${what} is paused`);
      // The first remedy offered is emptying the Trash, then a backup.
      const remedies = await refusal.locator(".tb-backup__remedies button").allTextContents();
      expect(remedies).toEqual(["Empty Trash", "Back up everything", "Close"]);
    };

    // A PDF insert is refused.
    await openInsertDialog(page);
    await openPdfInDialog(page, samplePdf([PAGE.A4]), 1);
    await chooseMode(page, "reference");
    await choosePages(page, [1]);
    await press(page, page.getByTestId("insert-confirm"));
    await expectRefusal("inserting PDF pages");
    await expect(insertDialog(page)).toHaveCount(0);
    await press(page, page.getByTestId("storage-full-close"));
    await expect(refusal).toHaveCount(0);

    // Issuing is paused where it is offered, with the reason and Empty Trash (UI-15).
    await press(page, page.getByTestId("pdf-menu"));
    const pdfMenu = page.getByTestId("pdf-menu-list");
    await expect(pdfMenu.getByTestId("menu-pdf-issue")).toBeDisabled();
    await expect(pdfMenu.getByTestId("menu-pdf-issue")).toContainText("issuing is paused");
    await expect(pdfMenu.getByTestId("menu-pdf-download")).toBeEnabled();
    await expect(pdfMenu.getByTestId("menu-pdf-empty-trash")).toBeVisible();
    await page.keyboard.press("Escape");
    await openRevisionList(page);
    await expect(page.getByTestId("revision-issue")).toBeDisabled();
    await expect(page.getByTestId("revision-issue-reason")).toContainText("issuing is paused");
    await expect(page.getByTestId("revision-empty-trash")).toBeVisible();

    // A revision whose preview was open before storage filled up is refused on confirming, and
    // nothing is issued.
    await mockStorageEstimate(page, { usage: 0.2 * GB, quota: GB });
    // Opening the tab again reads storage again.
    await closeRevisionList(page);
    await openRevisionList(page);
    await expect(page.getByTestId("revision-issue")).toBeEnabled();
    await press(page, page.getByTestId("revision-issue"));
    await fillIssueDetails(page);
    await previewShown(page);
    await mockStorageEstimate(page, { usage: 0.93 * GB, quota: GB });
    await press(page, page.getByTestId("preview-confirm"));
    await expectRefusal("issuing new revisions");
    await expect(previewDialog(page)).toHaveCount(0);
    expect(await storedRevisions(page)).toHaveLength(0);
    await press(page, page.getByTestId("storage-full-close"));

    // Drawing is still saved.
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.3, y: 0.62 }, { x: 0.36, y: 0.68 }),
    );
    // Export and backup still work.
    await backUpEverything(page);
    await expectBackupState(page, "backed-up");

    // "Empty Trash", from the refusal and from where issuing is offered, leads to the Trash.
    await openRevisionList(page);
    await expect(page.getByTestId("revision-empty-trash")).toBeVisible();
    await closeRevisionList(page);
    await openInsertDialog(page);
    await openPdfInDialog(page, samplePdf([PAGE.A4]), 1);
    await chooseMode(page, "reference");
    await choosePages(page, [1]);
    await press(page, page.getByTestId("insert-confirm"));
    await expect(refusal).toBeVisible();
    await press(page, page.getByTestId("storage-full-empty-trash"));
    await expect(page).toHaveURL(/\/trash$/);
    await page.goBack();
    await waitForCanvas(page);
    await chooseFromPdfMenu(page, "empty-trash");
    await expect(page).toHaveURL(/\/trash$/);
  });

  test("without a quota the meter shows usage only and never blocks", async ({ page }) => {
    await mockStorageEstimate(page, { usage: 35_200_000 });
    await openEditor(page);
    await expect(storageMeter(page)).toHaveAttribute("data-level", "unknown");
    await openBackupDialog(page);
    await expect(page.getByTestId("backup-dialog-storage")).toContainText("35.2 MB used");
    await press(page, page.getByTestId("backup-dialog-close"));

    await boardWithSheet(page);
    await openInsertDialog(page);
    await openPdfInDialog(page, samplePdf([PAGE.A4]), 1);
    await chooseMode(page, "reference");
    await choosePages(page, [1]);
    await press(page, page.getByTestId("insert-confirm"));
    await expect(insertDialog(page)).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByTestId("storage-full-dialog")).toHaveCount(0);
  });
});
