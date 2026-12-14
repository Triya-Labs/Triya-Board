import { readFileSync } from "node:fs";
import { elementValues, openEditor } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { itemNames, libraryItem, openLibrary, placeItem, storedLibrary } from "./library.ts";
import { minTarget } from "./touchAudit.ts";

/**
 * LIB-1: a small starter library of generic engineering symbols comes with the app. It is drawn
 * for this project (scripts/starter-library/items.ts) and bundled as a standard library file.
 */

const STARTER_NAMES = [
  "North arrow",
  "Section marker",
  "Detail marker",
  "Centerline",
  "Break line",
  "Flow arrow",
  "Scale bar (NTS)",
  "HOLD stamp",
  "PRELIMINARY stamp",
];

const STARTER_FILE = readFileSync(
  new URL("../../src/features/library/starter.excalidrawlib", import.meta.url),
  "utf8",
);

test.describe("LIB-1: the starter library", () => {
  test("the bundled file is read by Excalidraw itself and holds the nine items, each named", async ({
    page,
  }) => {
    await openEditor(page);
    // Excalidraw's own reader (`updateLibrary`, which uses `loadLibraryFromBlob`) takes the file.
    const read = await page.evaluate(async (text) => {
      const canvas = window.__triyaCanvas;
      if (!canvas) throw new Error("The canvas test hook is missing");
      const items = await canvas.setLibrary(text);
      return items.map((item) => ({ name: item.name, shapes: item.elements.length }));
    }, STARTER_FILE);
    expect(read.map((item) => item.name)).toEqual(STARTER_NAMES);
    expect(read.every((item) => item.shapes > 0)).toBe(true);
  });

  test("open the library: Starter shows the nine items, and the north arrow goes onto the board", async ({
    page,
  }) => {
    // 44 px by touch, 36 px with a mouse (UI-3, DECISIONS D-050).
    const min = await minTarget(page);
    await openEditor(page);
    await openLibrary(page);
    expect(await itemNames(page, "starter")).toEqual(STARTER_NAMES);
    // Every item shows a picture of itself, drawn by Excalidraw.
    await expect(
      libraryItem(page, "starter", "North arrow").locator(".tb-library__preview svg"),
    ).toBeAttached();
    // The panel's controls are comfortable touch targets.
    for (const target of [
      libraryItem(page, "starter", "North arrow").getByTestId("library-place"),
      libraryItem(page, "starter", "North arrow").getByTestId("library-more"),
      page.getByTestId("library-add-selection"),
    ]) {
      const box = await target.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(min);
      expect(box?.height).toBeGreaterThanOrEqual(min);
    }

    await placeItem(page, "starter", "North arrow");
    await expect.poll(() => elementValues(page, "type")).toEqual(["ellipse", "line", "text"]);
    expect(await elementValues(page, "text")).toContain("N");
    // A copy: new ids, one group of its own, selected so it can be moved at once.
    const ids = (await elementValues(page, "id")) as string[];
    expect(ids.some((id) => id.startsWith("starter-"))).toBe(false);
    const groups = (await elementValues(page, "groupIds")) as string[][];
    expect(new Set(groups.map((group) => group.join()))).toHaveProperty("size", 1);
    expect(groups[0]).toHaveLength(1);
    const selected = await page.evaluate(() => window.__triyaCanvas?.getSelectedElementIds() ?? []);
    expect(selected.length).toBeGreaterThan(0);

    // Placed twice, the two copies are separate shapes in separate groups.
    await placeItem(page, "starter", "North arrow");
    await expect.poll(async () => (await elementValues(page, "id")).length).toBe(6);
    const twice = (await elementValues(page, "groupIds")) as string[][];
    expect(new Set(twice.map((group) => group.join())).size).toBe(2);
  });

  test("a starter item cannot be deleted, but can be copied into My library", async ({ page }) => {
    await openEditor(page);
    await openLibrary(page);
    await press(page, libraryItem(page, "starter", "HOLD stamp").getByTestId("library-more"));
    await expect(page.getByTestId("action-library-copy")).toBeVisible();
    await expect(page.getByTestId("action-library-delete")).toHaveCount(0);
    await expect(page.getByTestId("action-library-rename")).toHaveCount(0);
    await press(page, page.getByTestId("action-library-copy"));

    await expect(libraryItem(page, "mine", "HOLD stamp")).toBeVisible();
    expect(await itemNames(page, "starter")).toEqual(STARTER_NAMES);
    const stored = await storedLibrary(page);
    expect(stored.map((item) => item.name)).toEqual(["HOLD stamp"]);
    // The copy is the user's own item; the starter items are never stored.
    expect(stored[0]?.id.startsWith("triya-starter-")).toBe(false);
  });
});
