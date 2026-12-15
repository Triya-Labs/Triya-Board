import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { TestFile } from "./canvas.ts";
import { dropFiles } from "./canvas.ts";
import { dragGhost, dragHand, pointOn, touchDragEnd, touchDragStart, touchDragTo } from "./drag.ts";
import { toast, undoFromToast } from "./explorer.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  leaveBoard,
  startAtHome,
  storedRows,
  treeOutline,
  treeRow,
} from "./home.ts";
import { touchOnly } from "./touch.ts";

/*
 * TREE-9, TREE-10 (REDESIGN.md §6.2, DECISIONS D-070): boards and folders are moved by dragging
 * them, with the mouse on the desktop and with a finger on the iPad, through the same plan and
 * transaction as "Move to…"; a drawing file dropped on a folder becomes a board there.
 */

const isTouch = (projectName: string) => projectName === "webkit-ipad";

test.describe("TREE-9: drag a board into another project", () => {
  test("the target shows while dragging, the number clash is named, Undo puts it back", async ({
    page,
  }, testInfo) => {
    const touch = isTouch(testInfo.project.name);
    const forbidden = touch ? await touchOnly(page) : null;
    await startAtHome(page);
    await createProject(page, { name: "Plant", prefix: "PL-" });
    await createBoard(page, "project", "Plant", { title: "Alpha" });
    await leaveBoard(page);
    // Another project with the same prefix: its first board is PL-001 too.
    await createProject(page, { name: "Yard", prefix: "PL-" });
    await createBoard(page, "project", "Yard", { title: "Gate" });
    await leaveBoard(page);
    await createFolder(page, "project", "Yard", "Incoming");
    const before = [
      "Unfiled",
      "  Untitled sketch",
      "Plant",
      "  PL-001 Alpha",
      "Yard",
      "  [Incoming]",
      "  PL-001 Gate",
    ];
    await expect.poll(() => treeOutline(page)).toEqual(before);

    const hand = dragHand(page, touch);
    await hand.start(treeRow(page, "board", "PL-001 Alpha"));
    await hand.to(await pointOn(treeRow(page, "folder", "Incoming")));
    // The ghost names what is carried and where it goes; the folder is the target.
    await expect(dragGhost(page)).toBeVisible();
    await expect(dragGhost(page).getByTestId("tree-drag-title")).toHaveText("PL-001 Alpha");
    await expect(dragGhost(page).getByTestId("tree-drag-hint")).toHaveText("To Yard / Incoming");
    await expect(treeRow(page, "folder", "Incoming")).toHaveAttribute("data-drop", "into");
    await expect(treeRow(page, "board", "PL-001 Alpha")).toHaveAttribute("data-dragging", "true");
    await hand.drop();

    await expect(dragGhost(page)).toHaveCount(0);
    await expect
      .poll(() => treeOutline(page))
      .toEqual([
        "Unfiled",
        "  Untitled sketch",
        "Plant",
        "Yard",
        "  [Incoming]",
        "    PL-001 Alpha",
        "  PL-001 Gate",
      ]);
    // ORG-3: a number already used in the other project is a warning, never a block.
    await expect(toast(page)).toContainText(
      "Moved “PL-001 Alpha” to Yard / Incoming. PL-001 is already used in Yard; it keeps its number.",
    );
    // The page stayed on Home: the drop did not open the board.
    await expect(page.getByTestId("home")).toBeVisible();

    await undoFromToast(page, (target) => press(page, target));
    await expect.poll(() => treeOutline(page)).toEqual(before);
    if (forbidden) expect((await forbidden()).keys).toEqual([]);
  });

  test("a press that moves only a little is a click or a scroll, and a drop outside the tree moves nothing", async ({
    page,
  }, testInfo) => {
    await startAtHome(page);
    await createFolder(page, "project", "Unfiled", "Incoming");
    const before = await treeOutline(page);

    if (isTouch(testInfo.project.name)) {
      // A finger that moves before the 400 ms hold is scrolling the list: no drag.
      await touchDragStart(page, treeRow(page, "board", "Untitled sketch"), 120);
      await touchDragTo(page, await pointOn(treeRow(page, "folder", "Incoming")));
      await expect(dragGhost(page)).toHaveCount(0);
      await touchDragEnd(page);
      await expect(page.getByTestId("notice")).toHaveCount(0);
      expect(await treeOutline(page)).toEqual(before);
      return;
    }

    // Under the 6 px threshold: an ordinary click, which opens the board.
    const at = await pointOn(treeRow(page, "board", "Untitled sketch"));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 3, at.y + 2);
    await page.mouse.up();
    await expect(page).toHaveURL(/\/b\//);
    await leaveBoard(page);

    // Dropped on the page beside the tree: nothing moves, and nothing is said.
    const hand = dragHand(page, false);
    await hand.start(treeRow(page, "board", "Untitled sketch"));
    await hand.to(await pointOn(page.locator(".tb-home__header h1")));
    await expect(dragGhost(page)).toBeVisible();
    await hand.drop();
    await expect(dragGhost(page)).toHaveCount(0);
    await expect(page.getByTestId("notice")).toHaveCount(0);
    expect(await treeOutline(page)).toEqual(before);

    // Esc in the middle of a drag cancels it.
    await hand.start(treeRow(page, "board", "Untitled sketch"));
    await hand.to(await pointOn(treeRow(page, "folder", "Incoming")));
    await expect(treeRow(page, "folder", "Incoming")).toHaveAttribute("data-drop", "into");
    await page.keyboard.press("Escape");
    await expect(dragGhost(page)).toHaveCount(0);
    await page.mouse.up();
    expect(await treeOutline(page)).toEqual(before);
    await expect(page.getByTestId("home")).toBeVisible();
  });
});

test.describe("TREE-9: drag a folder with what is in it", () => {
  test("a long press lifts the folder; into its own child is refused; into another folder it moves whole", async ({
    page,
  }, testInfo) => {
    const touch = isTouch(testInfo.project.name);
    const forbidden = touch ? await touchOnly(page) : null;
    await startAtHome(page);
    await createProject(page, { name: "Plant", prefix: "PL-" });
    await createFolder(page, "project", "Plant", "Civil");
    await createFolder(page, "folder", "Civil", "Drawings");
    await createBoard(page, "folder", "Civil", { title: "Layout" });
    await leaveBoard(page);
    await createFolder(page, "project", "Plant", "Mechanical");
    const before = [
      "Unfiled",
      "  Untitled sketch",
      "Plant",
      "  [Civil]",
      "    [Drawings]",
      "    PL-001 Layout",
      "  [Mechanical]",
    ];
    await expect.poll(() => treeOutline(page)).toEqual(before);
    const foldersBefore = await storedRows(page, "folders");

    // Pages listening on the document (Excalidraw does, in the editor) must not hear the drag.
    await page.evaluate(() => {
      const heard: string[] = [];
      (window as unknown as { __triyaHeard: string[] }).__triyaHeard = heard;
      for (const type of ["pointermove", "pointerup"]) {
        document.addEventListener(type, (event) => {
          if ((event as PointerEvent).pointerType !== "mouse") heard.push(type);
        });
      }
    });

    // A finger held long enough: the row lifts and its menu opens, as on any long press. Moving
    // on puts the menu away and drags. With the mouse there is no hold.
    const civil = treeRow(page, "folder", "Civil");
    if (touch) {
      await touchDragStart(page, civil, 650);
      await expect(civil).toHaveAttribute("data-armed", "true");
      await expect(page.getByTestId("tree-menu")).toBeVisible();
      await touchDragTo(page, await pointOn(treeRow(page, "folder", "Drawings")));
      await expect(page.getByTestId("tree-menu")).toHaveCount(0);
    } else {
      await dragHand(page, false).start(civil);
      await dragHand(page, false).to(await pointOn(treeRow(page, "folder", "Drawings")));
    }
    await expect(dragGhost(page)).toHaveAttribute("data-state", "refused");
    await expect(dragGhost(page).getByTestId("tree-drag-hint")).toHaveText(
      "Not allowed: A folder cannot go into itself or into a folder inside it.",
    );
    await expect(treeRow(page, "folder", "Drawings")).toHaveAttribute("data-drop", "refused");
    if (touch) await touchDragEnd(page);
    else await page.mouse.up();
    await expect(toast(page)).toContainText(
      "Nothing was moved. A folder cannot go into itself or into a folder inside it.",
    );
    expect(await treeOutline(page)).toEqual(before);
    expect(await storedRows(page, "folders")).toEqual(foldersBefore);

    // Into a folder beside it: it goes with everything in it, in one move.
    const hand = dragHand(page, touch);
    await hand.start(civil);
    await hand.to(await pointOn(treeRow(page, "folder", "Mechanical")));
    await expect(dragGhost(page).getByTestId("tree-drag-hint")).toHaveText("To Plant / Mechanical");
    await hand.drop();
    await expect
      .poll(() => treeOutline(page))
      .toEqual([
        "Unfiled",
        "  Untitled sketch",
        "Plant",
        "  [Mechanical]",
        "    [Civil]",
        "      [Drawings]",
        "      PL-001 Layout",
      ]);
    await expect(toast(page)).toContainText("Moved “Civil” to Plant / Mechanical.");

    if (touch) {
      expect(
        await page.evaluate(() => (window as unknown as { __triyaHeard: string[] }).__triyaHeard),
      ).toEqual([]);
    }
    if (forbidden) expect((await forbidden()).keys).toEqual([]);
  });
});

test.describe("TREE-9: a tree taller than the window", () => {
  test("a folded folder opens under a held drag, and the list scrolls near its edge", async ({
    page,
  }, testInfo) => {
    const touch = isTouch(testInfo.project.name);
    await startAtHome(page);
    await createProject(page, { name: "Plant" });
    await createFolder(page, "project", "Plant", "Archive");
    await createFolder(page, "folder", "Archive", "Old");
    for (let bay = 1; bay <= 14; bay += 1) {
      await createFolder(page, "project", "Plant", `Bay ${String(bay).padStart(2, "0")}`);
    }
    await createFolder(page, "project", "Plant", "Zeta");
    // Archive folded shut.
    await press(page, treeRow(page, "folder", "Archive").getByTestId("tree-fold"));
    await expect(treeRow(page, "folder", "Old")).toHaveCount(0);
    const size = page.viewportSize();
    if (!size) throw new Error("No viewport");
    // As short as the app allows: a shorter window is a phone's, and gets the phone notice.
    const height = 640;
    await page.setViewportSize({ width: size.width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    // Home's tree scrolls in its own pane (UI-18), which the folders made above may have
    // scrolled: the drag starts from a row in sight.
    await page.getByTestId("home-tree").evaluate((element) => element.scrollTo(0, 0));

    // Held over the folded folder, it opens; the drag goes on into the folder inside it.
    const hand = dragHand(page, touch);
    await hand.start(treeRow(page, "board", "Untitled sketch"));
    await hand.to(await pointOn(treeRow(page, "folder", "Archive")));
    await expect(treeRow(page, "folder", "Archive")).toHaveAttribute("data-drop", "into");
    await expect(treeRow(page, "folder", "Old")).toBeVisible();
    await expect(treeRow(page, "folder", "Archive")).toHaveAttribute("aria-expanded", "true");
    await hand.to(await pointOn(treeRow(page, "folder", "Old")));
    await expect(treeRow(page, "folder", "Old")).toHaveAttribute("data-drop", "into");
    await hand.drop();
    await expect(toast(page)).toContainText("Moved “Untitled sketch” to Plant / Archive / Old.");

    // Zeta, at the bottom of the tree, is below the window.
    const zeta = treeRow(page, "folder", "Zeta");
    // Home's tree scrolls in its own pane, under the places and above the Trash (UI-18).
    const pane = page.getByTestId("home-tree");
    await page.evaluate(() => window.scrollTo(0, 0));
    await pane.evaluate((element) => element.scrollTo(0, 0));
    const zetaTop = (await zeta.boundingBox())?.y ?? 0;
    expect(zetaTop).toBeGreaterThan(height);

    // Held near the pane's bottom edge, the list scrolls until Zeta comes into view.
    const view = await pane.boundingBox();
    if (!view) throw new Error("No tree pane");
    const viewBottom = Math.min(view.y + view.height, height);
    await hand.start(treeRow(page, "board", "Untitled sketch"));
    await hand.to({ x: 200, y: viewBottom - 10 });
    await expect
      .poll(
        async () => {
          const box = await zeta.boundingBox();
          return box !== null && box.y >= view.y && box.y + box.height <= viewBottom;
        },
        { message: "Zeta scrolled into view" },
      )
      .toBe(true);
    expect(await pane.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    // Onto Zeta. The tree ends there, so the page stays still under the pointer.
    await hand.to(await pointOn(zeta));
    await expect(zeta).toHaveAttribute("data-drop", "into");
    await hand.drop();
    await expect(toast(page)).toContainText("Moved “Untitled sketch” to Plant / Zeta.");
  });
});

// Made for this repository: see tests/fixtures/README.md.
const DRAWING = new URL("../fixtures/pump-room.excalidraw", import.meta.url);
const drawing = (name: string): TestFile => ({
  name,
  mimeType: "application/json",
  bytes: readFileSync(DRAWING),
});

/** Sends a `dragover` with files to a row, as a file dragged from the desktop does. */
async function dragFileOver(page: Page, testId: string, name: string): Promise<void> {
  const row = page.locator(`[data-testid="${testId}"][data-name="${name}"]`);
  const dataTransfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["{}"], "x.excalidraw", { type: "application/json" }));
    return transfer;
  });
  await row.dispatchEvent("dragover", { dataTransfer, bubbles: true, cancelable: true });
  await dataTransfer.dispose();
}

test.describe("TREE-10: a drawing file dropped on the Explorer", () => {
  test("on a folder it becomes a board there; anywhere else it goes to Unfiled, as before", async ({
    page,
  }) => {
    await startAtHome(page);
    await createProject(page, { name: "Plant", prefix: "PL-" });
    await createFolder(page, "project", "Plant", "Incoming");

    // The folder shows as the target while the file is over it.
    await dragFileOver(page, "tree-folder", "Incoming");
    await expect(treeRow(page, "folder", "Incoming")).toHaveAttribute("data-drop", "into");

    await dropFiles(page, treeRow(page, "folder", "Incoming"), [drawing("Pump room.excalidraw")]);
    await expect(treeRow(page, "folder", "Incoming")).not.toHaveAttribute("data-drop");
    await expect(toast(page)).toContainText("“Pump room” was added to Incoming.");
    // Home stays: the person is putting things in order. The new board is in the folder.
    await expect(page.getByTestId("home")).toBeVisible();
    await expect
      .poll(() => treeOutline(page))
      .toEqual(["Unfiled", "  Untitled sketch", "Plant", "  [Incoming]", "    Pump room"]);
    const folder = (await storedRows(page, "folders")).find((row) => row.name === "Incoming");
    const board = (await storedRows(page, "boards")).find((row) => row.title === "Pump room");
    // EXP-5 otherwise: no number, no revisions.
    expect(board).toMatchObject({
      projectId: folder?.projectId,
      folderId: folder?.id,
      number: null,
      issuedHash: null,
    });

    // The toast opens the new board.
    await press(page, toast(page).getByTestId("notice-action"));
    await expect(page).toHaveURL(new RegExp(`/b/${String(board?.id)}`));
    await leaveBoard(page);

    // Dropped on Home beside the tree: a new board in Unfiled, opened at once (EXP-5).
    await dropFiles(page, page.getByTestId("home"), [drawing("Cooling.excalidraw")]);
    await expect(page.getByTestId("board-title")).toHaveText("Cooling");
    const cooling = (await storedRows(page, "boards")).find((row) => row.title === "Cooling");
    expect(cooling).toMatchObject({ projectId: "unfiled", folderId: null });
  });
});
