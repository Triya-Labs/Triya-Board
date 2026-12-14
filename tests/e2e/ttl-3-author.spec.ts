import type { Page } from "@playwright/test";
import { openEditor, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { leaveBoard } from "./home.ts";
import { openSheetList, placeSheet, sheetsOnCanvas } from "./sheets.ts";
import {
  answerAuthorPrompt,
  authorDialog,
  chooseStripVariant,
  skipAuthorPrompt,
  storedAuthor,
  stripFields,
  stripTexts,
  waitForStoredStrips,
} from "./strip.ts";

/** Leaves the open board and starts a new quick sketch from the home screen. */
async function newQuickSketch(page: Page): Promise<void> {
  const before = page.url();
  await leaveBoard(page);
  await press(page, page.getByTestId("quick-sketch"));
  await expect(page).not.toHaveURL(before);
  await waitForCanvas(page);
}

/** The author on a sheet's strip, once the strip is there; undefined when it shows none. */
async function authorOn(page: Page, sheetId: string): Promise<string | undefined> {
  await expect.poll(async () => (await stripFields(page, sheetId)).sheet).toBeDefined();
  return (await stripFields(page, sheetId)).author;
}

test.describe("TTL-3: the author's name", () => {
  test("the first strip asks for the name once, and the answer is used on later boards", async ({
    page,
  }) => {
    await openEditor(page);
    // Nothing is asked before there is a strip to show it on.
    await expect(authorDialog(page)).toHaveCount(0);
    expect(await storedAuthor(page)).toBeUndefined();

    const first = await placeSheet(page, undefined, { authorPrompt: "leave" });
    // The question comes with the sheet, in the same step; the sheet is already there.
    await expect(authorDialog(page)).toBeVisible();
    await expect(page.getByTestId("author-name")).toHaveValue("");
    await expect(page.getByTestId("author-skip")).toHaveText("Skip");
    expect(await sheetsOnCanvas(page)).toHaveLength(1);

    await answerAuthorPrompt(page, "  S.   Patil ");
    await expect.poll(async () => (await stripFields(page, first.id)).author).toBe("S. Patil");
    expect((await stripTexts(page, first.id))["label:author"]).toBe("DRAWN BY");
    // Kept on this device, tidied.
    await expect.poll(() => storedAuthor(page)).toBe("S. Patil");

    // Not asked again: not for the next sheet, not after a reload, not on the next board.
    const second = await placeSheet(
      page,
      { size: "A4", orientation: "portrait" },
      {
        authorPrompt: "leave",
      },
    );
    await expect.poll(() => authorOn(page, second.id)).toBe("S. Patil");
    await expect(authorDialog(page)).toHaveCount(0);

    // The reload is of the board with its sheets: it does not wait for a save that is still due.
    await waitForStoredStrips(page);
    await page.reload();
    await waitForCanvas(page);
    await expect(authorDialog(page)).toHaveCount(0);
    expect(await authorOn(page, first.id)).toBe("S. Patil");

    await newQuickSketch(page);
    const later = await placeSheet(page, undefined, { authorPrompt: "leave" });
    await expect.poll(() => authorOn(page, later.id)).toBe("S. Patil");
    await expect(authorDialog(page)).toHaveCount(0);
  });

  test("the question can be skipped, and is then not asked again", async ({ page }) => {
    await openEditor(page);
    const first = await placeSheet(page, undefined, { authorPrompt: "leave" });
    await expect(authorDialog(page)).toBeVisible();
    await skipAuthorPrompt(page);

    // The strip has no author cell at all, and the device remembers that none was given.
    expect(await authorOn(page, first.id)).toBeUndefined();
    expect(Object.keys(await stripTexts(page, first.id))).not.toContain("label:author");
    await expect.poll(() => storedAuthor(page)).toBeNull();

    const second = await placeSheet(
      page,
      { size: "A4", orientation: "portrait" },
      {
        authorPrompt: "leave",
      },
    );
    expect(await authorOn(page, second.id)).toBeUndefined();
    await expect(authorDialog(page)).toHaveCount(0);

    await waitForStoredStrips(page);
    await page.reload();
    await waitForCanvas(page);
    await expect(authorDialog(page)).toHaveCount(0);

    await newQuickSketch(page);
    const later = await placeSheet(page, undefined, { authorPrompt: "leave" });
    expect(await authorOn(page, later.id)).toBeUndefined();
    await expect(authorDialog(page)).toHaveCount(0);
  });

  test("an empty answer counts as skipping", async ({ page }) => {
    await openEditor(page);
    const sheet = await placeSheet(page, undefined, { authorPrompt: "leave" });
    await answerAuthorPrompt(page, "   ");
    expect(await authorOn(page, sheet.id)).toBeUndefined();
    await expect.poll(() => storedAuthor(page)).toBeNull();
  });

  test("the name can be given, changed and taken away from the sheet list", async ({ page }) => {
    await openEditor(page);
    const first = await placeSheet(page);
    const second = await placeSheet(page, { size: "A4", orientation: "portrait" });
    expect(await authorOn(page, second.id)).toBeUndefined();

    await openSheetList(page);
    await expect(page.getByTestId("strip-author")).toContainText("Add your name");
    await press(page, page.getByTestId("strip-author"));
    await expect(authorDialog(page)).toBeVisible();
    // Asked for by the person this time: the way out is "Cancel", and it changes nothing.
    await expect(page.getByTestId("author-skip")).toHaveText("Cancel");
    await press(page, page.getByTestId("author-skip"));
    await expect(authorDialog(page)).toHaveCount(0);
    expect(await storedAuthor(page)).toBeNull();

    await press(page, page.getByTestId("strip-author"));
    await answerAuthorPrompt(page, "S. Patil");
    for (const sheet of [first, second]) {
      await expect.poll(async () => (await stripFields(page, sheet.id)).author).toBe("S. Patil");
    }
    // The line as the strip prints it (UI-12).
    await expect(page.getByTestId("strip-author-line")).toHaveText("Drawn by: S. Patil");
    await expect.poll(() => storedAuthor(page)).toBe("S. Patil");

    // Changed: the dialog starts from the name as it is.
    await press(page, page.getByTestId("strip-author"));
    await expect(page.getByTestId("author-name")).toHaveValue("S. Patil");
    await answerAuthorPrompt(page, "Shubham P.");
    for (const sheet of [first, second]) {
      await expect.poll(async () => (await stripFields(page, sheet.id)).author).toBe("Shubham P.");
    }

    // Taken away: the cell goes, and the strip closes up.
    await press(page, page.getByTestId("strip-author"));
    await answerAuthorPrompt(page, "");
    for (const sheet of [first, second]) {
      await expect
        .poll(async () => Object.keys(await stripTexts(page, sheet.id)))
        .not.toContain("label:author");
    }
    await expect.poll(() => storedAuthor(page)).toBeNull();
    await expect(page.getByTestId("strip-author")).toContainText("Add your name");
  });

  test("a board without a strip does not ask; the question waits for the first strip", async ({
    page,
  }) => {
    await openEditor(page);
    await chooseStripVariant(page, "none");
    const sheet = await placeSheet(page, undefined, { authorPrompt: "leave" });
    await expect(authorDialog(page)).toHaveCount(0);
    expect(await storedAuthor(page)).toBeUndefined();

    // The strip is switched on: now there is somewhere to show the name.
    await openSheetList(page);
    await press(page, page.getByTestId("strip-minimal"));
    await answerAuthorPrompt(page, "S. Patil");
    await expect.poll(async () => (await stripFields(page, sheet.id)).author).toBe("S. Patil");
  });
});
