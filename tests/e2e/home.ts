import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { boardPath, openEditor, waitForCanvas } from "./canvas.ts";
import { press } from "./fixtures.ts";

/**
 * Helpers for the home screen, the project tree and the Trash. They drive the app the way a
 * person does, by tapping and typing, so the same spec runs on the desktop and on the iPad
 * project with touch only.
 */

/** Goes to the home screen from wherever the page is, by address, and waits for it. */
export async function gotoHome(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await showTree(page);
}

/**
 * Makes sure the left pane, with the Explorer, is on screen. On an upright iPad it is a drawer
 * that starts shut (UI-18); elsewhere it is always there and this does nothing.
 */
export async function showTree(page: Page): Promise<void> {
  const toggle = page.getByTestId("home-nav-toggle");
  if (!(await toggle.isVisible())) return;
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await press(page, toggle);
  await expect(page.getByTestId("explorer")).toBeVisible();
}

/** Opens Home's "…" menu in the header and picks one of its items: about, install, feedback. */
export async function homeMenuAction(page: Page, item: string): Promise<void> {
  await press(page, page.getByTestId("home-menu"));
  const menu = page.getByTestId("home-menu-list");
  await expect(menu).toBeVisible();
  await press(page, menu.getByTestId(`menu-${item}`));
  await expect(menu).toHaveCount(0);
}

/** The boards in Home's main pane, as cards or register rows, by their link. */
export function boardLinks(page: Page): Locator {
  return page.getByTestId("home-main").getByTestId("board-link");
}

/**
 * Starts the app on a fresh profile and lands on the home screen. The first launch opens a
 * blank board (HOME-3), so there is one board, "Untitled sketch", in Unfiled.
 */
export async function startAtHome(page: Page): Promise<void> {
  await openEditor(page);
  await leaveBoard(page);
}

/** Leaves the open board for the home screen, through the board's own Home control. */
export async function leaveBoard(page: Page): Promise<void> {
  await press(page, page.getByTestId("board-home"));
  await expect(page.getByTestId("home")).toBeVisible();
  await showTree(page);
}

export type RowKind = "project" | "folder" | "board";

/** A row of the project tree, by what it is and what it is called. */
export function treeRow(page: Page, kind: RowKind, name: string): Locator {
  return page.locator(`[data-testid="tree-${kind}"][data-name="${name}"]`);
}

/** The tree as indented text, top to bottom: the way it reads on screen. */
export async function treeOutline(page: Page): Promise<string[]> {
  return page.locator('[data-testid="project-tree"] > [data-id]').evaluateAll((rows) =>
    rows.map((row) => {
      const element = row as HTMLElement;
      const depth = Number(element.dataset.depth ?? "0");
      const name = element.dataset.name ?? "";
      const kind = (element.dataset.testid ?? "").replace("tree-", "");
      return "  ".repeat(depth) + (kind === "folder" ? `[${name}]` : name);
    }),
  );
}

/** Opens the menu of a tree row by its "…" button, and leaves it open. */
export async function openRowMenu(page: Page, kind: RowKind, name: string): Promise<Locator> {
  await press(page, treeRow(page, kind, name).getByTestId("tree-actions"));
  const menu = page.getByTestId("tree-menu");
  await expect(menu).toBeVisible();
  return menu;
}

/** Opens the menu of a tree row and picks one of its items. */
export async function rowAction(
  page: Page,
  kind: RowKind,
  name: string,
  action: string,
): Promise<void> {
  const menu = await openRowMenu(page, kind, name);
  await press(page, menu.getByTestId(`menu-${action}`));
  await expect(menu).toHaveCount(0);
}

/** The field of an item being created in the tree. */
export function newItemField(page: Page): Locator {
  return page.getByTestId("tree-new").getByTestId("inline-edit-input");
}

/** Types a name into the open inline field of a new or renamed item, and keeps it with ✓. */
export async function keepInlineName(page: Page, field: Locator, name: string): Promise<void> {
  await field.fill(name);
  await press(page, page.getByTestId("inline-edit-keep"));
}

export interface ProjectInput {
  readonly name: string;
  readonly prefix?: string;
  /** `letters`, `numbers`, `p-numbers` or `custom`. */
  readonly scheme?: string;
  readonly customLabels?: string;
}

export async function createProject(page: Page, project: ProjectInput): Promise<void> {
  await press(page, page.getByTestId("new-project"));
  await page.getByTestId("project-name").fill(project.name);
  if (project.prefix !== undefined) await page.getByTestId("project-prefix").fill(project.prefix);
  if (project.scheme !== undefined) await press(page, page.getByTestId(`scheme-${project.scheme}`));
  if (project.customLabels !== undefined) {
    await page.getByTestId("project-custom-labels").fill(project.customLabels);
  }
  await press(page, page.getByTestId("project-save"));
  await expect(page.getByTestId("project-dialog")).toHaveCount(0);
  await expect(treeRow(page, "project", project.name)).toBeVisible();
}

/** Creates a folder inside a project or a folder. */
export async function createFolder(
  page: Page,
  parentKind: "project" | "folder",
  parentName: string,
  name: string,
): Promise<void> {
  await rowAction(page, parentKind, parentName, "new-folder");
  await keepInlineName(page, newItemField(page), name);
  await expect(page.getByTestId("tree-new")).toHaveCount(0);
  await expect(treeRow(page, "folder", name)).toBeVisible();
}

export interface NewBoardInput {
  readonly title: string;
  /** Typed over whatever number is suggested. Leave out to take the suggestion as it is. */
  readonly number?: string;
}

/**
 * Starts a new board in a project or folder: its title field opens in place in the tree, with
 * the project's next free number beside it (DOC-2, TREE-2). Leaves the field open.
 */
export async function startNewBoard(
  page: Page,
  parentKind: "project" | "folder",
  parentName: string,
): Promise<void> {
  await rowAction(page, parentKind, parentName, "new-board");
  await expect(newItemField(page)).toBeVisible();
}

/**
 * Creates a board inside a project or a folder. The app opens the new board; this waits for its
 * canvas and returns its address, leaving the page on the board.
 */
export async function createBoard(
  page: Page,
  parentKind: "project" | "folder",
  parentName: string,
  board: NewBoardInput,
): Promise<string> {
  await startNewBoard(page, parentKind, parentName);
  const suggested = page.getByTestId("new-board-number");
  const offered = (await suggested.count()) > 0 ? ((await suggested.textContent()) ?? "") : "";
  await keepInlineName(page, newItemField(page), board.title);
  await waitForCanvas(page);
  // A new board takes the next free number; another one is set in "Title and number" (DOC-1).
  if (board.number !== undefined && board.number !== offered) {
    await press(page, page.getByTestId("board-title"));
    await expect(page.getByTestId("rename-dialog")).toBeVisible();
    await page.getByTestId("number-input").fill(board.number);
    await press(page, page.getByTestId("rename-save"));
    await expect(page.getByTestId("rename-dialog")).toHaveCount(0);
  }
  return boardPath(page);
}

/** Moves a board or a folder with the "Move to…" dialog, to a project or folder by name. */
export async function moveTo(
  page: Page,
  kind: "board" | "folder",
  name: string,
  destination: string,
): Promise<void> {
  await rowAction(page, kind, name, "move");
  await press(page, moveDestination(page, destination));
  await press(page, page.getByTestId("move-confirm"));
  await expect(page.getByTestId("move-dialog")).toHaveCount(0);
}

export function moveDestination(page: Page, name: string): Locator {
  return page.locator(`[data-testid="move-destination"][data-name="${name}"]`);
}

/** Deletes a tree row: its "Delete" action, then the confirmation. */
export async function deleteRow(page: Page, kind: RowKind, name: string): Promise<void> {
  await rowAction(page, kind, name, "delete");
  await press(page, page.getByTestId("delete-dialog").getByTestId("confirm-ok"));
  await expect(page.getByTestId("delete-dialog")).toHaveCount(0);
  await expect(treeRow(page, kind, name)).toHaveCount(0);
}

export async function openTrash(page: Page): Promise<void> {
  await press(page, page.getByTestId("open-trash"));
  await expect(page.getByTestId("trash")).toBeVisible();
}

export function trashEntry(page: Page, label: string): Locator {
  return page.locator(`[data-testid="trash-entry"][data-label="${label}"]`);
}

/**
 * Waits until storage remembers this many projects and folders as folded shut. Folding shows at
 * once and is written a moment later, so a test that folds and then reloads waits for this.
 */
export async function waitForFoldedCount(page: Page, count: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const rows = await storedRows(page, "settings");
        const folded = rows.find((row) => row.key === "collapsedTreeNodes")?.value;
        return Array.isArray(folded) ? folded.length : 0;
      },
      { message: "the folded rows are stored" },
    )
    .toBe(count);
}

/** Reads a table of the app's database, to check what really is in browser storage. */
export async function storedRows(page: Page, table: string): Promise<Record<string, unknown>[]> {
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
