import type { Page } from "@playwright/test";
import { backUpEverything, backupStatus, expectBackupState, withoutSavePicker } from "./backup.ts";
import { andWaitForSave, drawShape, openEditor, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { leaveBoard } from "./home.ts";
import { downloadFrom } from "./revisions.ts";
import { minTarget } from "./touchAudit.ts";

/**
 * STO-3: the backup status is always on screen, on the home screen and in the editor. A full
 * export is a backup; changes after it are not. After about a week of changes without a backup a
 * reminder appears, and on an iPad it says how to install the app.
 */

const DAY = 24 * 60 * 60 * 1000;

test.describe("STO-3: backup status", () => {
  test.beforeEach(async ({ page }) => {
    await withoutSavePicker(page);
  });

  test("moves from never, to changes after an edit, to backed up after a full export, and back", async ({
    page,
  }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const target = await minTarget(page);
    await openEditor(page);
    await expectBackupState(page, "never");
    await expect(backupStatus(page)).toContainText("Never backed up");
    // The control fits in the editor's bar, on an iPad held upright too, and is a 44 px target.
    const box = await backupStatus(page).boundingBox();
    const width = page.viewportSize()?.width ?? 0;
    expect(box && box.x + box.width).toBeLessThanOrEqual(width);
    expect(box?.width).toBeGreaterThanOrEqual(target);
    expect(box?.height).toBeGreaterThanOrEqual(target);

    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }),
    );
    await expectBackupState(page, "changes");
    // The editor's bar says it in fewer words; the age shows there once it is a day or more.
    await expect(backupStatus(page)).toContainText("Not backed up");
    await expect(backupStatus(page)).toHaveAttribute(
      "aria-label",
      /^Not backed up · less than an hour\./,
    );

    // A partial export is not a backup.
    await press(page, backupStatus(page));
    const exportBoard = page.getByTestId("export-board");
    await expect(exportBoard).toBeVisible();
    await press(page, exportBoard);
    await expect(page.getByTestId("notice").filter({ hasText: "was exported" })).toBeVisible();
    await expectBackupState(page, "changes");

    await backUpEverything(page);
    await expectBackupState(page, "backed-up");
    await expect(
      page.getByTestId("notice").filter({ hasText: "Everything was backed up" }),
    ).toBeVisible();

    await andWaitForSave(page, () =>
      drawShape(page, "ellipse", { x: 0.55, y: 0.3 }, { x: 0.62, y: 0.38 }),
    );
    await expectBackupState(page, "changes");

    // The same status on the home screen, with the age in full.
    await leaveBoard(page);
    await expectBackupState(page, "changes");
    await expect(backupStatus(page)).toContainText("Not backed up · less than an hour");
  });

  test("a reminder appears after seven days of changes without a backup, and comes back daily", async ({
    page,
    browserName,
  }) => {
    await openEditor(page);
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }),
    );
    await expectBackupState(page, "changes");
    const reminder = page.getByTestId("backup-reminder");
    await expect(reminder).toHaveCount(0);

    // Six days on: not yet.
    const start = await page.evaluate(() => Date.now());
    await page.clock.setFixedTime(start + 6 * DAY);
    await page.reload();
    await waitForCanvas(page);
    await expectBackupState(page, "changes");
    await expect(backupStatus(page)).toContainText("6 days");
    await expect(reminder).toHaveCount(0);

    // Eight days on.
    await page.clock.setFixedTime(start + 8 * DAY);
    await page.reload();
    await waitForCanvas(page);
    await expect(reminder).toBeVisible();
    await expect(reminder).toContainText("has not been backed up for 8 days");
    const ipad = browserName === "webkit";
    // On the iPad it comes with how to install the app; Safari may clear a site's storage.
    await expect(page.getByTestId("install-guidance")).toHaveCount(ipad ? 1 : 0);
    if (ipad)
      await expect(page.getByTestId("install-guidance")).toContainText("Add to Home Screen");

    // Put off: gone for the day, back the next.
    await press(page, page.getByTestId("reminder-later"));
    await expect(reminder).toHaveCount(0);
    await page.clock.setFixedTime(start + 8 * DAY + 60 * 60 * 1000);
    await page.reload();
    await waitForCanvas(page);
    await expectBackupState(page, "changes");
    await expect(reminder).toHaveCount(0);
    await page.clock.setFixedTime(start + 9 * DAY + 60 * 60 * 1000);
    await page.reload();
    await waitForCanvas(page);
    await expect(reminder).toBeVisible();

    // Backed up from the reminder itself: it goes, and does not come back.
    await backUpEverythingFromReminder(page);
    await expectBackupState(page, "backed-up");
    await page.reload();
    await waitForCanvas(page);
    await expectBackupState(page, "backed-up");
    await expect(reminder).toHaveCount(0);
  });
});

async function backUpEverythingFromReminder(page: Page) {
  await downloadFrom(page, () => press(page, page.getByTestId("reminder-backup")));
  await expect(page.getByTestId("backup-reminder")).toHaveCount(0);
}
