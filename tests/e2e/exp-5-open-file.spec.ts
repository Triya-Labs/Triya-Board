import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { TestFile } from "./canvas.ts";
import {
  andWaitForSave,
  boardPath,
  drawShape,
  dropFiles,
  elementTypes,
  elementValues,
  interactiveCanvas,
  openEditor,
  SAMPLE_IMAGE,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import { leaveBoard, startAtHome, storedRows, treeOutline, treeRow } from "./home.ts";

// Made for this repository: see tests/fixtures/README.md.
const DRAWING = new URL("../fixtures/pump-room.excalidraw", import.meta.url);
const DRAWING_TYPES = ["rectangle", "ellipse", "arrow", "text", "image"];

const drawing = (name = "pump-room.excalidraw"): TestFile => ({
  name,
  mimeType: "application/json",
  bytes: readFileSync(DRAWING),
});

const textFile = (name: string, text: string): TestFile => ({
  name,
  mimeType: "text/plain",
  bytes: Buffer.from(text),
});

test.describe("EXP-5: plain .excalidraw files open as new boards", () => {
  test("dropping a .excalidraw file on the app creates a new board in Unfiled with its content", async ({
    page,
  }) => {
    await startAtHome(page);
    await dropFiles(page, page.getByTestId("home"), [drawing("Pump room.excalidraw")]);

    // One file opens at once, as a board of its own.
    await waitForCanvas(page);
    await expect(page.getByTestId("board-title")).toHaveText("Pump room");
    await expect.poll(() => elementTypes(page)).toEqual(DRAWING_TYPES);
    expect(await elementValues(page, "text")).toContain("Pump room, strainer upstream");
    // The picture in the file came along and is on the canvas.
    await expect
      .poll(() => page.evaluate(() => Object.keys(window.__triyaCanvas?.getFiles() ?? {}).length))
      .toBe(1);

    // The file was saved with the view scrolled far away. The board opens on its drawing.
    const view = await page.evaluate(() => {
      const state = window.__triyaCanvas?.getAppState();
      return { scrollX: state?.scrollX, scrollY: state?.scrollY };
    });
    expect(view).not.toEqual({ scrollX: 4000, scrollY: -2500 });

    // It is stored as a board in Unfiled, with no number, and can be searched by its text.
    const board = boardPath(page);
    const stored = (await storedRows(page, "boards")).find((row) => row.title === "Pump room");
    expect(stored).toMatchObject({
      projectId: "unfiled",
      folderId: null,
      number: null,
      searchText: "pump room, strainer upstream",
    });
    expect(await storedRows(page, "blobs")).toHaveLength(1);

    await leaveBoard(page);
    expect(await treeOutline(page)).toEqual(["Unfiled", "  Pump room", "  Untitled sketch"]);
    await page.reload();
    await press(page, treeRow(page, "board", "Pump room").getByTestId("tree-link"));
    await waitForCanvas(page);
    expect(boardPath(page)).toBe(board);
    expect(await elementTypes(page)).toEqual(DRAWING_TYPES);
  });

  test("the file picker on the home screen opens a file the same way", async ({ page }) => {
    await startAtHome(page);
    await expect(page.getByTestId("open-file")).toBeVisible();
    await page.getByTestId("open-file-input").setInputFiles(fileURLToPath(DRAWING));

    await waitForCanvas(page);
    await expect(page.getByTestId("board-title")).toHaveText("pump-room");
    await expect.poll(() => elementTypes(page)).toEqual(DRAWING_TYPES);
    const boards = await storedRows(page, "boards");
    expect(boards.map((board) => board.title).sort()).toEqual(["Untitled sketch", "pump-room"]);
  });

  test("a file that is not a drawing shows a clear error and creates nothing", async ({ page }) => {
    await startAtHome(page);
    const before = await storedRows(page, "boards");

    await dropFiles(page, page.getByTestId("home"), [
      textFile("notes.excalidraw", "these are not the shapes you are looking for"),
    ]);
    const notice = page.getByTestId("notice");
    await expect(notice).toHaveCount(1);
    await expect(notice).toContainText("“notes.excalidraw” could not be opened.");
    await expect(notice).toContainText("It is not an Excalidraw file");
    await press(page, notice.getByTestId("notice-dismiss"));
    await expect(notice).toHaveCount(0);

    // A library is a different kind of file, and says so.
    await page.getByTestId("open-file-input").setInputFiles({
      name: "valves.excalidrawlib",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ type: "excalidrawlib", version: 2, libraryItems: [] })),
    });
    await expect(notice).toContainText("It is an Excalidraw library, not a drawing");

    await expect(page.getByTestId("home")).toBeVisible();
    expect(await storedRows(page, "boards")).toEqual(before);
    expect(await treeOutline(page)).toEqual(["Unfiled", "  Untitled sketch"]);
  });

  test("several files at once become several boards; a bad one among them is named", async ({
    page,
  }) => {
    await startAtHome(page);
    await dropFiles(page, page.getByTestId("home"), [
      drawing("Area 1.excalidraw"),
      textFile("broken.excalidraw", "{"),
      drawing("Area 2.excalidraw"),
    ]);
    await expect(page.getByTestId("notice")).toHaveCount(2);
    await expect(page.getByTestId("notices")).toContainText("2 boards were added to Unfiled.");
    await expect(page.getByTestId("notices")).toContainText("“broken.excalidraw” could not be");
    await expect
      .poll(() => treeOutline(page))
      .toEqual(["Unfiled", "  Area 1", "  Area 2", "  Untitled sketch"]);
    // Both boards use the same picture, and it is stored once.
    expect(await storedRows(page, "blobs")).toHaveLength(1);
  });

  test("a drawing dropped on an open board becomes a new board and leaves the open one alone", async ({
    page,
  }) => {
    await openEditor(page);
    const first = boardPath(page);
    await andWaitForSave(page, () => drawShape(page, "diamond"));

    await dropFiles(page, interactiveCanvas(page), [drawing("Pump room.excalidraw")]);
    await expect(page).not.toHaveURL(new RegExp(`${first}$`));
    await waitForCanvas(page);
    await expect(page.getByTestId("board-title")).toHaveText("Pump room");
    await expect.poll(() => elementTypes(page)).toEqual(DRAWING_TYPES);

    // The board that was open still has its own drawing, and only that.
    await openEditor(page, first);
    expect(await elementTypes(page)).toEqual(["diamond"]);
    await expect(page.getByTestId("board-title")).toHaveText("Untitled sketch");
  });

  test("a picture dropped on an open board still goes to the canvas", async ({ page }) => {
    await openEditor(page);
    const board = boardPath(page);
    await andWaitForSave(page, () =>
      dropFiles(page, interactiveCanvas(page), [
        { name: "photo.png", mimeType: "image/png", bytes: readFileSync(SAMPLE_IMAGE) },
      ]),
    );
    expect(boardPath(page)).toBe(board);
    expect(await elementTypes(page)).toEqual(["image"]);
    expect(await storedRows(page, "boards")).toHaveLength(1);
  });
});
