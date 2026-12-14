import type { Page } from "@playwright/test";
import {
  backupStatus,
  expectBackupState,
  exportedZip,
  openBackupDialog,
  withoutSavePicker,
} from "./backup.ts";
import { andWaitForSave, drawShape, openEditor, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  linkMirror,
  manifestText,
  setFolderPermission,
  waitForMirrorRun,
  withMirrorFolder,
} from "./mirror.ts";

/**
 * UI-17: the save status's popover says where the work is (saved here, backed up, mirrored,
 * storage) and offers the backup; the backup dialog leads with the summary and one primary
 * action, with the import choices in one menu.
 */

async function openStatusPopover(page: Page) {
  await press(page, page.getByTestId("save-status"));
  const popover = page.getByTestId("status-popover");
  await expect(popover).toBeVisible();
  return popover;
}

test.describe("UI-17: save and backup", () => {
  test("the popover says saved, backup and storage, and Download backup ZIP counts as a backup", async ({
    page,
  }) => {
    await withoutSavePicker(page);
    await openEditor(page);
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }),
    );
    await expectBackupState(page, "changes");

    let popover = await openStatusPopover(page);
    await expect(popover.getByRole("heading")).toHaveText([
      "Saved in this browser",
      "Backup and storage",
    ]);
    await expect(popover.getByTestId("popover-backup")).toHaveAttribute("data-state", "changes");
    await expect(popover.getByTestId("popover-backup")).toContainText(
      "No separate backup yet. Save a copy before switching devices or clearing site data.",
    );
    await expect(popover.getByTestId("popover-storage")).toContainText(/^Storage: /);
    await expect(popover.getByTestId("popover-backup-zip")).toHaveText("Download backup ZIP");

    const { fileName, entries } = await exportedZip(page, () =>
      press(page, popover.getByTestId("popover-backup-zip")),
    );
    expect(fileName).toMatch(/\.zip$/);
    expect([...entries.keys()].some((path) => path.endsWith(".excalidraw"))).toBe(true);
    await expect(popover).toHaveCount(0);
    await expectBackupState(page, "backed-up");

    popover = await openStatusPopover(page);
    await expect(popover.getByTestId("popover-backup")).toHaveAttribute("data-state", "backed-up");
    await expect(popover.getByTestId("popover-backup")).toContainText(/^Backed up .* ago\.$/);
    // "Backup and mirror…" opens the full dialog.
    await press(page, popover.getByTestId("popover-backup-dialog"));
    await expect(page.getByTestId("backup-dialog")).toBeVisible();
    await expect(popover).toHaveCount(0);
  });

  test("the backup dialog leads with the summary, one primary action and a single import menu", async ({
    page,
    browserName,
  }) => {
    await openEditor(page);
    const dialog = await openBackupDialog(page);
    await expect(dialog.getByRole("heading").first()).toHaveText("Backup and mirror");
    await expect(dialog.getByTestId("backup-dialog-status")).toContainText(
      "No separate backup yet.",
    );
    await expect(dialog.getByTestId("backup-dialog-storage")).toBeVisible();

    const primary = dialog.locator(".tb-button--primary");
    await expect(primary).toHaveCount(1);
    await expect(primary).toHaveText("Download backup ZIP");
    await expect(primary).toHaveAttribute("data-testid", "backup-everything");

    // The footer is one row: Import backup on the left, Close and the primary on the right.
    const footer = [
      dialog.getByTestId("import-backup"),
      dialog.getByTestId("backup-dialog-close"),
      dialog.getByTestId("backup-everything"),
    ];
    const boxes = await Promise.all(footer.map((button) => button.boundingBox()));
    const middles = boxes.map((box) => (box ? box.y + box.height / 2 : Number.NaN));
    for (const middle of middles) expect(Math.abs(middle - (middles[0] ?? 0))).toBeLessThan(2);
    expect(boxes[0]?.x ?? 0).toBeLessThan(boxes[1]?.x ?? 0);

    await press(page, dialog.getByTestId("import-backup"));
    const menu = page.getByTestId("import-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByTestId("menu-import-zip")).toHaveText("ZIP file…");
    // Folders can be read on Chrome and Edge only.
    await expect(menu.getByTestId("menu-import-folder")).toHaveCount(
      browserName === "webkit" ? 0 : 1,
    );
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await press(page, dialog.getByTestId("backup-dialog-close"));
    await expect(dialog).toHaveCount(0);
  });

  test("a mirror that needs permission again shows Reconnect in the popover, and Reconnect resumes it", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === "webkit", "Folders can be linked on Chrome and Edge only");
    await withMirrorFolder(page.context());
    await openEditor(page);
    await linkMirror(page);

    let popover = await openStatusPopover(page);
    await expect(popover.getByTestId("popover-mirror")).toHaveAttribute("data-mirror", "current");
    await expect(popover.getByTestId("popover-mirror-reconnect")).toHaveCount(0);
    await page.keyboard.press("Escape");

    await setFolderPermission(page, "prompt");
    await page.reload();
    await waitForCanvas(page);
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "paused");
    const paused = await manifestText(page);
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }),
    );

    popover = await openStatusPopover(page);
    await expect(popover.getByTestId("popover-mirror")).toHaveAttribute("data-mirror", "paused");
    await expect(popover.getByTestId("popover-mirror")).toContainText(
      "Mirroring is paused until you reconnect.",
    );
    await press(page, popover.getByTestId("popover-mirror-reconnect"));
    await expect(popover).toHaveCount(0);
    await waitForMirrorRun(page, paused);
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "current");

    // The backup dialog says the same, with Reconnect as its mirror action while paused.
    await setFolderPermission(page, "prompt");
    await page.reload();
    await waitForCanvas(page);
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "paused");
    // (The status itself reconnects with one click while paused, so the dialog opens from here.)
    popover = await openStatusPopover(page);
    await press(page, popover.getByTestId("popover-backup-dialog"));
    const dialog = page.getByTestId("backup-dialog");
    await expect(dialog.getByTestId("mirror-resume")).toHaveText("Reconnect");
  });
});
