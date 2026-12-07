import type { Page } from "@playwright/test";
import {
  backUpEverything,
  chooseZipToImport,
  expectBackupState,
  withoutSavePicker,
  zip,
} from "./backup.ts";
import { drawShape, openEditor } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  addSelection,
  closeLibrary,
  inFreshProfile,
  itemNames,
  openLibrary,
  renameItem,
  storedLibrary,
} from "./library.ts";
import {
  changedFiles,
  linkMirror,
  MANIFEST,
  MIRROR_ROOT,
  mirrorTree,
  text,
  waitForMirrorRun,
  withMirrorFolder,
} from "./mirror.ts";

/**
 * STO-4: the personal library travels with backups. It is `library.excalidrawlib` at the root of
 * every full export and of the mirror, a full import merges it back, and a change to it counts
 * as a change for the backup status.
 */

const LIBRARY_FILE = "Triya Board/library.excalidrawlib";

interface LibraryFile {
  readonly type: string;
  readonly libraryItems: { readonly id: string; readonly name: string }[];
}

/** Adds the rectangle just drawn to My library as `name`. */
async function addToLibrary(page: Page, name: string, at: { x: number; y: number }) {
  await drawShape(page, "rectangle", at, { x: at.x + 0.08, y: at.y + 0.08 });
  await openLibrary(page);
  await addSelection(page, "Untitled item");
  await renameItem(page, "Untitled item", name);
  // On an upright iPad the sidebar covers the end of the board's bar, where the backup status is.
  await closeLibrary(page);
}

test.describe("STO-4: the personal library in backups and the mirror", () => {
  test.beforeEach(async ({ page }) => {
    await withoutSavePicker(page);
  });

  test("a library change counts for the backup status; a full backup holds it and a full import merges it", async ({
    page,
    browser,
  }) => {
    await openEditor(page);
    await addToLibrary(page, "Pump skid", { x: 0.55, y: 0.3 });
    const { entries } = await backUpEverything(page);
    await expectBackupState(page, "backed-up");

    const file = JSON.parse(new TextDecoder().decode(entries.get(LIBRARY_FILE))) as LibraryFile;
    expect(file.type).toBe("excalidrawlib");
    expect(file.libraryItems.map((item) => item.name)).toEqual(["Pump skid"]);

    // Adding to the library is a change that is not backed up yet.
    await addToLibrary(page, "Valve", { x: 0.55, y: 0.6 });
    await expectBackupState(page, "changes");

    // Imported on another device, the library joins the one there.
    const bytes = zip(Object.fromEntries(entries));
    await inFreshProfile(browser, async (fresh) => {
      await openEditor(fresh);
      await chooseZipToImport(fresh, bytes, "Triya Board backup.zip");
      await expect(fresh.getByTestId("import-summary")).toContainText(
        "Its library of 1 item joins My library",
      );
      await press(fresh, fresh.getByTestId("import-confirm"));
      await expect(
        fresh.getByTestId("notice").filter({ hasText: "Added 1 item to My library." }),
      ).toBeVisible();
      expect((await storedLibrary(fresh)).map((item) => item.name)).toEqual(["Pump skid"]);
      await openLibrary(fresh);
      expect(await itemNames(fresh, "mine")).toEqual(["Pump skid"]);
      await closeLibrary(fresh);

      // A second import adds nothing to the library.
      await chooseZipToImport(fresh, bytes, "Triya Board backup.zip");
      await press(fresh, fresh.getByTestId("import-confirm"));
      await expect(fresh.getByTestId("import-dialog")).toHaveCount(0);
      expect(await storedLibrary(fresh)).toHaveLength(1);
    });
  });

  test("adding a library item rewrites only library.excalidrawlib in the mirror", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === "webkit", "Folders can be linked on Chrome and Edge only");
    await withMirrorFolder(page.context());
    await openEditor(page);
    await linkMirror(page);
    const before = await mirrorTree(page);
    expect((JSON.parse(text(before.files[LIBRARY_FILE])) as LibraryFile).libraryItems).toEqual([]);

    await addToLibrary(page, "Strainer", { x: 0.55, y: 0.3 });
    await waitForMirrorRun(page, text(before.files[MANIFEST]));
    await expectBackupState(page, "backed-up");
    const after = await mirrorTree(page);
    // The board itself changed too: the rectangle was drawn on it.
    expect(changedFiles(before, after)).toContain(`${MIRROR_ROOT}/library.excalidrawlib`);
    const file = JSON.parse(text(after.files[LIBRARY_FILE])) as LibraryFile;
    expect(file.libraryItems.map((item) => item.name)).toEqual(["Strainer"]);
  });
});
