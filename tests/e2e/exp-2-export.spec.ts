import type { Page } from "@playwright/test";
import {
  backUpEverything,
  exportedZip,
  json,
  pickedFile,
  unzip,
  withFakeSavePicker,
  withoutSavePicker,
} from "./backup.ts";
import { andWaitForSave, drawShape } from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  deleteRow,
  leaveBoard,
  rowAction,
  startAtHome,
  treeRow,
} from "./home.ts";

/**
 * EXP-1, EXP-2: everything, a project, a folder or a board is exported as a zip in the open
 * format, from the project tree and from the backup control. Each zip holds exactly its subtree.
 */

/**
 * Pump Station / Sketches / Piping / SK-001 Inlet manifold, Pump Station / Sketches / SK-002
 * Layout, and in Unfiled the first launch's board. A board in the Trash too, which no export
 * holds.
 */
async function buildTree(page: Page): Promise<void> {
  await startAtHome(page);
  await createProject(page, { name: "Pump Station", prefix: "SK-" });
  await createFolder(page, "project", "Pump Station", "Sketches");
  await createFolder(page, "folder", "Sketches", "Piping");
  await createBoard(page, "folder", "Piping", { title: "Inlet manifold", number: "SK-001" });
  await andWaitForSave(page, () =>
    drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }),
  );
  await leaveBoard(page);
  await createBoard(page, "folder", "Sketches", { title: "Layout", number: "SK-002" });
  await leaveBoard(page);
  await createBoard(page, "project", "Pump Station", { title: "Old idea", number: "SK-003" });
  await leaveBoard(page);
  await deleteRow(page, "board", "SK-003 Old idea");
  await expect(treeRow(page, "board", "SK-003 Old idea")).toHaveCount(0);
}

const ROOT = "Triya Board/";
const PUMP = `${ROOT}Pump Station/`;
const INLET = `${PUMP}Sketches/Piping/SK-001 Inlet manifold/`;
const LAYOUT = `${PUMP}Sketches/SK-002 Layout/`;
const UNFILED_BOARD = `${ROOT}Unfiled/Untitled sketch/`;

const sorted = (paths: Iterable<string>) => [...paths].sort();

test.describe("EXP-2: export at every level", () => {
  test.beforeEach(async ({ page }) => {
    await withoutSavePicker(page);
  });

  test("a board, a folder, a project and everything each give exactly their subtree", async ({
    page,
  }) => {
    await buildTree(page);

    const board = await exportedZip(page, () =>
      rowAction(page, "board", "SK-002 Layout", "export"),
    );
    expect(board.fileName).toMatch(/^SK-002 Layout \d{4}-\d{2}-\d{2}\.zip$/);
    expect(sorted(board.entries.keys())).toEqual(
      sorted([
        ROOT,
        `${ROOT}triya.json`,
        PUMP,
        `${PUMP}project.json`,
        `${PUMP}Sketches/`,
        LAYOUT,
        `${LAYOUT}SK-002 Layout.excalidraw`,
      ]),
    );
    expect(json(board.entries, `${ROOT}triya.json`)).toMatchObject({
      format: "triya-board",
      formatVersion: 1,
      scope: "board",
    });

    const folder = await exportedZip(page, () => rowAction(page, "folder", "Piping", "export"));
    expect(folder.fileName).toMatch(/^Piping \d{4}-\d{2}-\d{2}\.zip$/);
    expect(sorted(folder.entries.keys())).toEqual(
      sorted([
        ROOT,
        `${ROOT}triya.json`,
        PUMP,
        `${PUMP}project.json`,
        `${PUMP}Sketches/`,
        `${PUMP}Sketches/Piping/`,
        INLET,
        `${INLET}SK-001 Inlet manifold.excalidraw`,
      ]),
    );

    const project = await exportedZip(page, () =>
      rowAction(page, "project", "Pump Station", "export"),
    );
    expect(sorted(project.entries.keys())).toEqual(
      sorted([
        ROOT,
        `${ROOT}triya.json`,
        PUMP,
        `${PUMP}project.json`,
        `${PUMP}Sketches/`,
        `${PUMP}Sketches/Piping/`,
        INLET,
        `${INLET}SK-001 Inlet manifold.excalidraw`,
        LAYOUT,
        `${LAYOUT}SK-002 Layout.excalidraw`,
      ]),
    );
    const manifest = json(project.entries, `${PUMP}project.json`);
    expect(manifest).toMatchObject({ name: "Pump Station", numberPrefix: "SK-", builtIn: false });
    expect((manifest.boards as { number: string }[]).map((entry) => entry.number).sort()).toEqual([
      "SK-001",
      "SK-002",
    ]);
    // The drawing is in the board's file, a standard Excalidraw document.
    const drawing = json(project.entries, `${INLET}SK-001 Inlet manifold.excalidraw`);
    expect(drawing).toMatchObject({ type: "excalidraw", version: 2 });
    expect((drawing.elements as { type: string }[]).map((element) => element.type)).toEqual([
      "rectangle",
    ]);

    const everything = await backUpEverything(page);
    expect(everything.fileName).toMatch(/^Triya Board backup \d{4}-\d{2}-\d{2}\.zip$/);
    expect(sorted(everything.entries.keys())).toEqual(
      sorted([
        ...project.entries.keys(),
        `${ROOT}library.excalidrawlib`,
        `${ROOT}Unfiled/`,
        `${ROOT}Unfiled/project.json`,
        UNFILED_BOARD,
        `${UNFILED_BOARD}Untitled sketch.excalidraw`,
      ]),
    );
    expect(json(everything.entries, `${ROOT}triya.json`)).toMatchObject({ scope: "all" });
    // Nothing from the Trash.
    expect([...everything.entries.keys()].some((path) => path.includes("Old idea"))).toBe(false);
  });

  test("an export is written through the save picker where the browser has one", async ({
    page,
  }) => {
    // Chrome and Edge have the picker; a stand-in answers here, so both projects run the path.
    await withFakeSavePicker(page, "My backup.zip");
    await startAtHome(page);
    await press(page, page.getByTestId("backup-status"));
    await press(page, page.getByTestId("backup-everything"));
    const entries = unzip(await pickedFile(page));
    expect(entries.has(`${ROOT}triya.json`)).toBe(true);
    expect(entries.has(`${UNFILED_BOARD}Untitled sketch.excalidraw`)).toBe(true);
    await expect(page.getByTestId("notice").filter({ hasText: "My backup.zip" })).toBeVisible();
  });
});
