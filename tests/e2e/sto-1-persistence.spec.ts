import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import {
  andWaitForSave,
  boardPath,
  drawShape,
  elementTypes,
  interactiveCanvas,
  openEditor,
  openMainMenu,
  quickSketchByShortcut,
  selectTool,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";

// Made for this repository: the app's own icon.
const SAMPLE_IMAGE = new URL("../../public/icons/icon-192.png", import.meta.url);

/** Pastes a picture into the canvas, the way a browser delivers one from the clipboard. */
async function pasteImage(page: Page): Promise<void> {
  // Excalidraw pastes at the pointer, and only while the canvas has the focus.
  const box = await interactiveCanvas(page).boundingBox();
  if (!box) throw new Error("The canvas is not visible");
  await selectTool(page, "selection");
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);

  await page.evaluate(
    (data) => {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(
        new File([new Uint8Array(data)], "pasted.png", { type: "image/png" }),
      );
      document.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
      );
    },
    [...readFileSync(SAMPLE_IMAGE)],
  );
}

/** Reads the app's databases directly, to check what really is in browser storage. */
async function storedRows(page: Page, table: string): Promise<Record<string, unknown>[]> {
  return page.evaluate(async (name) => {
    const open = indexedDB.open("triya-g1");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const request = db.transaction(name).objectStore(name).getAll();
      const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
        request.onerror = () => reject(request.error);
      });
      // Binary data does not travel back to the test; its kind and size are enough.
      const describe = (value: unknown): unknown => {
        if (value instanceof ArrayBuffer) return { kind: "ArrayBuffer", size: value.byteLength };
        if (value instanceof Blob) return { kind: "Blob", size: value.size };
        return value;
      };
      return rows.map((row) =>
        Object.fromEntries(Object.entries(row).map(([key, value]) => [key, describe(value)])),
      );
    } finally {
      db.close();
    }
  }, table);
}

test.describe("STO-1: boards are kept in browser storage", () => {
  test("draw, reload, and the drawing is there", async ({ page }) => {
    await openEditor(page);
    await andWaitForSave(page, async () => {
      await drawShape(page, "rectangle", { x: 0.5, y: 0.2 }, { x: 0.7, y: 0.35 });
      await selectTool(page, "text");
      const box = await interactiveCanvas(page).boundingBox();
      if (!box) throw new Error("The canvas is not visible");
      await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.6);
      await page.keyboard.type("Pump P-101");
      await page.keyboard.press("Escape");
    });

    await page.reload();
    await waitForCanvas(page);

    expect(await elementTypes(page)).toEqual(["rectangle", "text"]);
    // The board row carries what search will look for (SRCH-1) and a hash of the content.
    const boards = await storedRows(page, "boards");
    expect(boards).toHaveLength(1);
    expect(boards[0]).toMatchObject({ projectId: "unfiled", searchText: "pump p-101" });
    expect(boards[0]?.draftHash).toMatch(/^[0-9a-f]{64}$/);
  });

  test("an image pasted in is there after a reload, stored once as a binary", async ({ page }) => {
    await openEditor(page);
    await andWaitForSave(page, async () => {
      await pasteImage(page);
      await expect.poll(() => elementTypes(page)).toEqual(["image"]);
      // The picture itself arrives a moment after its element.
      await expect
        .poll(() => page.evaluate(() => Object.keys(window.__triyaCanvas?.getFiles() ?? {}).length))
        .toBe(1);
    });
    await expect.poll(async () => (await storedRows(page, "blobs")).length).toBe(1);

    await page.reload();
    await waitForCanvas(page);

    expect(await elementTypes(page)).toEqual(["image"]);
    const files = await page.evaluate(() =>
      Object.values(window.__triyaCanvas?.getFiles() ?? {}).map((file) => ({
        id: file.id as string,
        mimeType: file.mimeType as string,
        isDataUrl: file.dataURL.startsWith("data:image/png;base64,"),
      })),
    );
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ mimeType: "image/png", isDataUrl: true });
    // The file id is the SHA-256 of the pasted file, and the key of the stored binary.
    expect(files[0]?.id).toMatch(/^[0-9a-f]{64}$/);
    const blobs = await storedRows(page, "blobs");
    expect(blobs).toHaveLength(1);
    expect(blobs[0]).toMatchObject({ hash: files[0]?.id, mimeType: "image/png" });
    // Kept as plain bytes: WebKit cannot store a Blob in a private window (D-021).
    expect(blobs[0]?.bytes).toMatchObject({ kind: "ArrayBuffer" });
    expect((blobs[0]?.bytes as { size: number } | undefined)?.size ?? 0).toBeGreaterThan(0);
    expect(blobs[0]?.size).toBe((blobs[0]?.bytes as { size: number } | undefined)?.size);
    // No data URL anywhere in the draft: the picture lives in the blob store only.
    const drafts = await storedRows(page, "drafts");
    expect(JSON.stringify(drafts)).not.toContain("data:image");
    expect(drafts[0]?.fileIds).toEqual([files[0]?.id]);
  });

  test("the same image on two boards is stored once (IN-5)", async ({ page }) => {
    await openEditor(page);
    await andWaitForSave(page, async () => {
      await pasteImage(page);
      await expect.poll(() => elementTypes(page)).toEqual(["image"]);
    });
    await expect.poll(async () => (await storedRows(page, "blobs")).length).toBe(1);

    await quickSketchByShortcut(page);
    await andWaitForSave(page, async () => {
      await pasteImage(page);
      await expect.poll(() => elementTypes(page)).toEqual(["image"]);
    });

    expect(await storedRows(page, "drafts")).toHaveLength(2);
    await expect.poll(async () => (await storedRows(page, "blobs")).length).toBe(1);
  });

  test("going home straight after drawing loses nothing", async ({ page }) => {
    await openEditor(page);
    const board = boardPath(page);
    await drawShape(page, "ellipse");
    // No waiting for the autosave: leaving the board must save what is pending.
    await press(page, page.getByTestId("board-home"));
    await expect(page.getByTestId("home")).toBeVisible();

    await openEditor(page, board);
    expect(await elementTypes(page)).toEqual(["ellipse"]);
  });

  test("looking at a board does not write to it", async ({ page }) => {
    await openEditor(page);
    await andWaitForSave(page, () => drawShape(page, "rectangle"));
    const before = await storedRows(page, "boards");

    await page.reload();
    await waitForCanvas(page);
    // Select the shape and open a menu: changes on screen, none to the drawing.
    await selectTool(page, "selection");
    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("The canvas is not visible");
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);
    await openMainMenu(page);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1_200);

    await expect(page.getByTestId("save-status")).toHaveAttribute("data-save-count", "0");
    const after = await storedRows(page, "boards");
    expect(after[0]?.updatedAt).toBe(before[0]?.updatedAt);
    expect(after[0]?.draftHash).toBe(before[0]?.draftHash);
  });

  test("a board address that does not exist says so and leads home", async ({ page }) => {
    await page.goto("/b/no-such-board");
    await expect(page.getByTestId("board-missing")).toContainText("This board is not here");
    await press(page, page.getByRole("link", { name: "Go to your boards" }));
    // Nothing was created on the way: this is still the first launch.
    await waitForCanvas(page);
  });
});

test.describe("DOC-1: a board has a title", () => {
  test("a new board is 'Untitled sketch', and a new title sticks", async ({ page }) => {
    await openEditor(page);
    const title = page.getByTestId("board-title");
    await expect(title).toHaveText("Untitled sketch");

    await press(page, title);
    await expect(page.getByTestId("rename-dialog")).toBeVisible();
    await page.getByTestId("rename-input").fill("Cooling water P&ID");
    await press(page, page.getByTestId("rename-save"));

    await expect(title).toHaveText("Cooling water P&ID");
    await expect(page).toHaveTitle("Cooling water P&ID · Triya Board");

    await page.reload();
    await waitForCanvas(page);
    await expect(page.getByTestId("board-title")).toHaveText("Cooling water P&ID");

    await press(page, page.getByTestId("board-home"));
    await expect(page.getByTestId("board-link")).toContainText("Cooling water P&ID");
  });

  test("the title can be changed from the canvas menu, and typing it does not draw", async ({
    page,
  }) => {
    await openEditor(page);
    await openMainMenu(page);
    await press(page, page.getByTestId("menu-rename-board"));
    // Letters and digits are tool shortcuts on the canvas. In the dialog they are just text.
    await page.getByTestId("rename-input").fill("");
    await page.keyboard.type("r2 d2 layout");
    await page.keyboard.press("Enter");

    await expect(page.getByTestId("board-title")).toHaveText("r2 d2 layout");
    expect(await elementTypes(page)).toEqual([]);
    // The keys did not reach the canvas: "r" and "d" would have switched tools.
    expect(await page.evaluate(() => window.__triyaCanvas?.getAppState().activeTool.type)).toBe(
      "selection",
    );
  });

  test("a blank title falls back to 'Untitled sketch', and Escape cancels", async ({ page }) => {
    await openEditor(page);
    await press(page, page.getByTestId("board-title"));
    await page.getByTestId("rename-input").fill("Temporary");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("rename-dialog")).toHaveCount(0);
    await expect(page.getByTestId("board-title")).toHaveText("Untitled sketch");

    await press(page, page.getByTestId("board-title"));
    await page.getByTestId("rename-input").fill("   ");
    await press(page, page.getByTestId("rename-save"));
    await expect(page.getByTestId("board-title")).toHaveText("Untitled sketch");
  });
});
