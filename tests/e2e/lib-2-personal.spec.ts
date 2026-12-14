import type { Page } from "@playwright/test";
import {
  boardPath,
  drawShape,
  dropFiles,
  elementValues,
  interactiveCanvas,
  openEditor,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { createBoard, leaveBoard, openTrash, trashEntry } from "./home.ts";
import {
  addSelection,
  EXCALIDRAW_MADE_LIBRARY,
  exportLibrary,
  importLibraryFile,
  inFreshProfile,
  itemAction,
  itemNames,
  libraryItem,
  libraryPanel,
  openLibrary,
  placeItem,
  renameItem,
  storedLibrary,
} from "./library.ts";

/**
 * LIB-2: a personal library the user grows from their own shapes, renames and deletes, which
 * every board on the device shares, and which is exported and imported as a standard
 * `.excalidrawlib` file, Excalidraw's own included.
 */

const notice = (page: Page, text: string) => page.getByTestId("notice").filter({ hasText: text });

/** Draws a rectangle, which stays selected, and adds it to My library as `name`. */
async function addRectangle(page: Page, name: string, at = { x: 0.55, y: 0.4 }): Promise<void> {
  await drawShape(page, "rectangle", at, { x: at.x + 0.1, y: at.y + 0.1 });
  await openLibrary(page);
  await addSelection(page, "Untitled item");
  await renameItem(page, "Untitled item", name);
}

test.describe("LIB-2: the personal library", () => {
  test("select shapes → Add selection: the item is in My library, after a reload, and on another board", async ({
    page,
  }) => {
    await openEditor(page);
    await openLibrary(page);
    await expect(page.getByTestId("library-mine-empty")).toBeVisible();
    // Nothing selected: "Add selection" cannot be pressed, and the panel says what to do (UI-13).
    await expect(page.getByTestId("library-add-selection")).toBeDisabled();
    await expect(page.getByTestId("library-add-hint")).toHaveText(
      "Select shapes on the board to add them to My library.",
    );

    await addRectangle(page, "Pump skid");
    expect(await itemNames(page, "mine")).toEqual(["Pump skid"]);
    expect((await storedLibrary(page)).map((item) => item.name)).toEqual(["Pump skid"]);

    await page.reload();
    await waitForCanvas(page);
    await openLibrary(page);
    expect(await itemNames(page, "mine")).toEqual(["Pump skid"]);

    // One library per device, shared by every board.
    await leaveBoard(page);
    await createBoard(page, "project", "Unfiled", { title: "Second" });
    await openLibrary(page);
    expect(await itemNames(page, "mine")).toEqual(["Pump skid"]);
    await placeItem(page, "mine", "Pump skid");
    await expect.poll(() => elementValues(page, "type")).toEqual(["rectangle"]);
  });

  test("a text in the selection names the item", async ({ page }) => {
    await openEditor(page);
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("The canvas is not visible");
    await page.evaluate(() => {
      const canvas = window.__triyaCanvas;
      if (!canvas) throw new Error("The canvas test hook is missing");
      const ids = canvas.placeElements([
        {
          id: "label",
          type: "text",
          x: 0,
          y: 0,
          width: 120,
          height: 25,
          text: "Valve V-12",
          originalText: "Valve V-12",
          fontSize: 20,
          fontFamily: 6,
          textAlign: "left",
          verticalAlign: "top",
          containerId: null,
          lineHeight: 1.25,
        },
      ] as never);
      canvas.selectElements(ids);
    });
    await openLibrary(page);
    await addSelection(page, "Valve V-12");
  });

  test("delete a personal item: it goes to the Trash, and restore brings it back", async ({
    page,
  }) => {
    await openEditor(page);
    const board = boardPath(page);
    await addRectangle(page, "Tank");

    await itemAction(page, "mine", "Tank", "delete");
    await expect(
      notice(page, "“Tank” was moved to the Trash. It can be restored for 30 days."),
    ).toBeVisible();
    await expect(page.getByTestId("library-mine-empty")).toBeVisible();
    expect((await storedLibrary(page))[0]?.trashedAt).not.toBeNull();

    await leaveBoard(page);
    await openTrash(page);
    const entry = trashEntry(page, "Tank");
    await expect(entry).toHaveAttribute("data-kind", "libraryItem");
    await expect(entry).toContainText("Library item");
    await expect(entry).toContainText("from Library");
    await press(page, entry.getByTestId("trash-restore"));
    await expect(notice(page, "“Tank” was restored.")).toBeVisible();
    await expect(trashEntry(page, "Tank")).toHaveCount(0);

    await openEditor(page, board);
    await openLibrary(page);
    expect(await itemNames(page, "mine")).toEqual(["Tank"]);
  });

  test("export My library → import the file into a fresh profile → the same items", async ({
    page,
    browser,
  }) => {
    await openEditor(page);
    await addRectangle(page, "Strainer");
    await press(page, libraryItem(page, "starter", "Flow arrow").getByTestId("library-more"));
    await press(page, page.getByTestId("action-library-copy"));
    await expect(libraryItem(page, "mine", "Flow arrow")).toBeVisible();
    const names = await itemNames(page, "mine");
    expect(names).toEqual(["Flow arrow", "Strainer"]);

    const exported = await exportLibrary(page);
    expect(exported.name).toMatch(/^My library \d{4}-\d{2}-\d{2}\.excalidrawlib$/);
    const file = JSON.parse(exported.text) as {
      type: string;
      libraryItems: { id: string; name: string }[];
    };
    expect(file.type).toBe("excalidrawlib");
    // Only the personal library: the starter items come with every copy of the app.
    expect(file.libraryItems.map((item) => item.name)).toEqual(names);

    await inFreshProfile(browser, async (fresh) => {
      await openEditor(fresh);
      await openLibrary(fresh);
      await expect(fresh.getByTestId("library-mine-empty")).toBeVisible();
      await importLibraryFile(fresh, { name: exported.name, buffer: Buffer.from(exported.text) });
      await expect(notice(fresh, "Added 2 items to My library.")).toBeVisible();
      expect(await itemNames(fresh, "mine")).toEqual(names);
      expect((await storedLibrary(fresh)).map((item) => item.id).sort()).toEqual(
        file.libraryItems.map((item) => item.id).sort(),
      );
    });
  });

  test("importing a library made in Excalidraw adds its items; importing it again adds nothing", async ({
    page,
  }) => {
    await openEditor(page);
    await openLibrary(page);
    await importLibraryFile(page, EXCALIDRAW_MADE_LIBRARY);
    await expect(notice(page, "Added 2 items to My library.")).toBeVisible();
    // An item Excalidraw saved without a name is named after its text.
    expect(await itemNames(page, "mine")).toEqual([
      "Tank and pump",
      "Pump room, strainer upstream",
    ]);
    await placeItem(page, "mine", "Tank and pump");
    await expect.poll(() => elementValues(page, "type")).toEqual(["rectangle", "ellipse"]);

    await importLibraryFile(page, EXCALIDRAW_MADE_LIBRARY);
    await expect(notice(page, "Nothing was added")).toBeVisible();
    expect(await storedLibrary(page)).toHaveLength(2);

    // A drawing is not a library, and says so.
    await importLibraryFile(page, {
      name: "sketch.excalidraw",
      buffer: Buffer.from(JSON.stringify({ type: "excalidraw", version: 2, elements: [] })),
    });
    await expect(notice(page, "“sketch.excalidraw” could not be imported.")).toBeVisible();
    expect(await storedLibrary(page)).toHaveLength(2);
  });

  test("a library file dropped on the board goes into My library", async ({ page }) => {
    await openEditor(page);
    await expect(libraryPanel(page)).toHaveCount(0);
    await dropFiles(page, interactiveCanvas(page), [
      {
        name: EXCALIDRAW_MADE_LIBRARY.name,
        mimeType: "",
        bytes: EXCALIDRAW_MADE_LIBRARY.buffer,
      },
    ]);
    // Excalidraw reads the file and opens the library: the app's panel, which keeps the items.
    await expect(libraryPanel(page)).toBeVisible();
    await expect
      .poll(() => storedLibrary(page).then((items) => items.map((item) => item.name).sort()))
      .toEqual(["Pump room, strainer upstream", "Tank and pump"]);
    await expect
      .poll(() => itemNames(page, "mine"))
      .toEqual(["Tank and pump", "Pump room, strainer upstream"]);
    // Nothing was put on the board.
    expect(await elementValues(page, "type")).toEqual([]);
  });

  test('Excalidraw\'s own "Add to library" puts the item in My library too', async ({ page }) => {
    await openEditor(page);
    await drawShape(page, "ellipse", { x: 0.55, y: 0.4 }, { x: 0.65, y: 0.5 });
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("The canvas is not visible");
    // The ellipse's edge, on its left: Excalidraw's context menu for the selected shape.
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.45, {
      button: "right",
    });
    await page.locator(".context-menu").getByText("Add to library").click();
    // The library opens and keeps the item, as one added from the panel.
    await expect(libraryPanel(page)).toBeVisible();
    await expect
      .poll(() => storedLibrary(page).then((items) => items.map((item) => item.name)))
      .toEqual(["Untitled item"]);
    await expect.poll(() => itemNames(page, "mine")).toEqual(["Untitled item"]);
  });
});
