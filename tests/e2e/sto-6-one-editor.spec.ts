import type { Page } from "@playwright/test";
import { boardPath, drawShape, elementTypes, openEditor, waitForCanvas } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";

const role = (page: Page) => page.getByTestId("editor");
/** The document island's status while it says "Read-only", with "Take over editing here". */
const banner = (page: Page) => page.locator('[data-testid="save-status"][data-state="read-only"]');

test.describe("STO-6: a board has one editor at a time on a device", () => {
  test("a second window on the same board is read-only", async ({ page, context }) => {
    await openEditor(page);
    await drawShape(page, "rectangle");
    await expect(role(page)).toHaveAttribute("data-role", "editor");
    await expect(banner(page)).toHaveCount(0);

    const second = await context.newPage();
    await openEditor(second, boardPath(page));

    await expect(role(second)).toHaveAttribute("data-role", "viewer");
    await expect(banner(second)).toContainText("Read-only");
    await expect(second.getByTestId("take-over")).toHaveText("Take over editing here");
    // It shows the board, and nothing can be drawn on it: there are no drawing tools.
    await expect(second.locator('[data-testid="toolbar-rectangle"]')).toHaveCount(0);
    for (const style of await second.getByTestId("style-toggle").getByRole("radio").all()) {
      await expect(style).toBeDisabled();
    }
    await expect(second.getByTestId("board-title")).toBeDisabled();
    await expect(second.getByTestId("save-status")).toHaveText("Read-only");
  });

  test("'Take over editing here' swaps the roles, and no edit is lost", async ({
    page,
    context,
  }) => {
    await openEditor(page);
    const second = await context.newPage();
    await openEditor(second, boardPath(page));
    await expect(role(second)).toHaveAttribute("data-role", "viewer");

    // The first window draws, and the second takes over before the autosave has had time to run.
    await drawShape(page, "rectangle", { x: 0.5, y: 0.2 }, { x: 0.65, y: 0.32 });
    await press(second, second.getByTestId("take-over"));

    await expect(role(second)).toHaveAttribute("data-role", "editor");
    await expect(banner(second)).toHaveCount(0);
    await waitForCanvas(second);
    await expect.poll(() => elementTypes(second)).toEqual(["rectangle"]);
    // The first window stepped down and still shows its drawing.
    await expect(role(page)).toHaveAttribute("data-role", "viewer");
    await expect(banner(page)).toBeVisible();
    expect(await elementTypes(page)).toEqual(["rectangle"]);

    // The second window draws; the first takes the board back and gets that too.
    await second.bringToFront();
    await drawShape(second, "ellipse", { x: 0.7, y: 0.5 }, { x: 0.85, y: 0.65 });
    await page.bringToFront();
    await press(page, page.getByTestId("take-over"));

    await expect(role(page)).toHaveAttribute("data-role", "editor");
    await waitForCanvas(page);
    await expect.poll(() => elementTypes(page)).toEqual(["rectangle", "ellipse"]);
    await expect(role(second)).toHaveAttribute("data-role", "viewer");

    // And it can go on drawing.
    await drawShape(page, "diamond", { x: 0.5, y: 0.7 }, { x: 0.65, y: 0.85 });
    expect(await elementTypes(page)).toEqual(["rectangle", "ellipse", "diamond"]);
  });

  test("two windows on different boards can both edit", async ({ page, context }) => {
    await openEditor(page);
    const firstBoard = boardPath(page);

    const second = await context.newPage();
    await second.goto("/");
    await press(second, second.getByTestId("quick-sketch"));
    await waitForCanvas(second);
    expect(boardPath(second)).not.toBe(firstBoard);

    await expect(role(page)).toHaveAttribute("data-role", "editor");
    await expect(role(second)).toHaveAttribute("data-role", "editor");

    await drawShape(second, "ellipse");
    await page.bringToFront();
    await drawShape(page, "rectangle");
    expect(await elementTypes(page)).toEqual(["rectangle"]);
    expect(await elementTypes(second)).toEqual(["ellipse"]);
  });

  test("when the editing window closes, the board is free again", async ({ page, context }) => {
    await openEditor(page);
    const board = boardPath(page);
    const second = await context.newPage();
    await openEditor(second, board);
    await expect(role(second)).toHaveAttribute("data-role", "viewer");

    await page.close();
    // The window that was read-only can take over at once…
    await press(second, second.getByTestId("take-over"));
    await expect(role(second)).toHaveAttribute("data-role", "editor");
    await second.close();

    // …and a window opened afterwards simply edits.
    const third = await context.newPage();
    await openEditor(third, board);
    await expect(role(third)).toHaveAttribute("data-role", "editor");
  });

  test("leaving a board for the home screen frees it too", async ({ page, context }) => {
    await openEditor(page);
    const board = boardPath(page);
    await press(page, page.getByTestId("board-home"));
    await expect(page.getByTestId("home")).toBeVisible();

    const second = await context.newPage();
    await openEditor(second, board);
    await expect(role(second)).toHaveAttribute("data-role", "editor");
  });
});
