import type { Page } from "@playwright/test";
import {
  backUpEverything,
  backupStatus,
  chooseImport,
  expectBackupState,
  openBackupDialog,
  withoutSavePicker,
} from "./backup.ts";
import {
  andWaitForSave,
  boardPath,
  drawShape,
  interactiveCanvas,
  openEditor,
  selectTool,
  waitForCanvas,
} from "./canvas.ts";
import { expect, press, test } from "./fixtures.ts";
import {
  createBoard,
  createFolder,
  createProject,
  deleteRow,
  gotoHome,
  leaveBoard,
  moveTo,
  openTrash,
  rowAction,
  startAtHome,
  treeRow,
} from "./home.ts";
import type { MirrorTree } from "./mirror.ts";
import {
  changedFiles,
  linkMirror,
  MANIFEST,
  MIRROR_ROOT,
  manifestText,
  mirrorSection,
  mirrorTree,
  setFolderPermission,
  text,
  waitForMirrorRun,
  withMirrorFolder,
} from "./mirror.ts";
import { issueRevision } from "./revisions.ts";
import { placeSheet } from "./sheets.ts";

/**
 * STO-2: on Chrome and Edge a folder can be linked, and the app keeps a copy of everything there,
 * one way, in the open format. The folder is the browser's private file system here; the real
 * folder picker is checked by hand at gate M3.
 */

const ROOT = `${MIRROR_ROOT}/`;
const UNFILED_DRAFT = `${ROOT}Unfiled/Untitled sketch/Untitled sketch.excalidraw`;

/** The mirror's files of the export, without its bookkeeping and its _Trash. */
function exported(tree: MirrorTree): Map<string, string> {
  return new Map(
    Object.entries(tree.files)
      .filter(
        ([path]) =>
          path.startsWith(ROOT) && path !== MANIFEST && !path.startsWith(`${ROOT}_Trash/`),
      )
      .map(([path, file]) => [path, file.data]),
  );
}

/** A project with a folder and a board, the board open in the editor. */
async function projectWithBoard(page: Page): Promise<void> {
  if (page.url() === "about:blank") await startAtHome(page);
  else await gotoHome(page);
  await createProject(page, { name: "Pump Station", prefix: "SK-" });
  await createFolder(page, "project", "Pump Station", "Sketches");
  await createBoard(page, "folder", "Sketches", { title: "Inlet" });
  await andWaitForSave(page, () =>
    drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }),
  );
}

test.describe("STO-2: the folder mirror", () => {
  test.beforeEach(async ({ page, browserName }) => {
    test.skip(browserName === "webkit", "Folders can be linked on Chrome and Edge only");
    await withMirrorFolder(page.context());
    await withoutSavePicker(page);
  });

  test("the first full write holds the same files as a zip of everything, and nothing outside Triya Board is touched", async ({
    page,
  }) => {
    await openEditor(page);
    // Something of the user's own is in the folder already.
    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const picked = await root.getDirectoryHandle("Picked folder", { create: true });
      const notes = await picked.getFileHandle("notes.txt", { create: true });
      const writable = await notes.createWritable();
      await writable.write("mine");
      await writable.close();
    });
    await projectWithBoard(page);
    await linkMirror(page);
    const tree = await mirrorTree(page);
    expect(text(tree.files["notes.txt"])).toBe("mine");
    expect(Object.keys(tree.files).filter((path) => !path.startsWith(ROOT))).toEqual(["notes.txt"]);

    const zip = await backUpEverything(page);
    const zipFiles = new Map(
      [...zip.entries.entries()]
        .filter(([path]) => !path.endsWith("/"))
        .map(([path, bytes]) => [path, Buffer.from(bytes).toString("base64")]),
    );
    const mirror = exported(tree);
    expect([...mirror.keys()].sort()).toEqual([...zipFiles.keys()].sort());
    for (const [path, data] of zipFiles) {
      if (path === `${ROOT}triya.json`) continue;
      expect(mirror.get(path), path).toBe(data);
    }
    // triya.json differs only in when it was written.
    const triya = (data: string | undefined) => {
      const { writtenAt: _when, ...rest } = JSON.parse(
        Buffer.from(data ?? "", "base64").toString(),
      );
      return rest;
    };
    expect(triya(mirror.get(`${ROOT}triya.json`))).toEqual(
      triya(zipFiles.get(`${ROOT}triya.json`)),
    );
    // Every folder of the zip is a folder of the mirror, the empty ones included.
    const zipDirs = [...zip.entries.keys()]
      .filter((path) => path.endsWith("/"))
      .map((path) => path.slice(0, -1));
    expect(tree.dirs.filter((dir) => dir.startsWith(MIRROR_ROOT)).sort()).toEqual(zipDirs.sort());
  });

  test("an edit rewrites only that board's draft, its project.json and the bookkeeping", async ({
    page,
  }) => {
    await projectWithBoard(page);
    await linkMirror(page);
    const before = await mirrorTree(page);

    await andWaitForSave(page, () =>
      drawShape(page, "ellipse", { x: 0.6, y: 0.3 }, { x: 0.7, y: 0.4 }),
    );
    await waitForMirrorRun(page, text(before.files[MANIFEST]));
    await expectBackupState(page, "backed-up");
    const after = await mirrorTree(page);
    expect(changedFiles(before, after)).toEqual([
      MANIFEST,
      `${ROOT}Pump Station/Sketches/SK-001 Inlet/SK-001 Inlet.excalidraw`,
      `${ROOT}Pump Station/project.json`,
    ]);
  });

  test("an issued revision's two files appear once, and a later edit does not touch them", async ({
    page,
  }) => {
    await openEditor(page);
    await drawShape(page, "rectangle", { x: 0.45, y: 0.45 }, { x: 0.55, y: 0.55 });
    await placeSheet(page, { size: "A4", orientation: "landscape" });
    await linkMirror(page);

    const beforeIssue = await manifestText(page);
    await issueRevision(page, { description: "First issue" });
    await waitForMirrorRun(page, beforeIssue);
    const issued = await mirrorTree(page);
    const revisionDir = `${ROOT}Unfiled/Untitled sketch/revisions/Rev A/`;
    const revisionFiles = Object.keys(issued.files)
      .filter((path) => path.startsWith(revisionDir))
      .sort();
    expect(revisionFiles).toEqual([
      `${revisionDir}Rev A Untitled sketch.excalidraw`,
      `${revisionDir}Rev A Untitled sketch.pdf`,
    ]);
    expect(
      Buffer.from(issued.files[revisionFiles[1] ?? ""]?.data ?? "", "base64")
        .subarray(0, 5)
        .toString(),
    ).toBe("%PDF-");

    await andWaitForSave(page, () =>
      drawShape(page, "ellipse", { x: 0.2, y: 0.2 }, { x: 0.3, y: 0.3 }),
    );
    await waitForMirrorRun(page, text(issued.files[MANIFEST]));
    const edited = await mirrorTree(page);
    const changed = changedFiles(issued, edited);
    expect(changed).toContain(UNFILED_DRAFT);
    expect(changed.filter((path) => path.startsWith(revisionDir))).toEqual([]);
  });

  test("a renamed and a moved board are followed, with no copy left behind", async ({ page }) => {
    await projectWithBoard(page);
    await leaveBoard(page);
    await linkMirror(page);

    let before = await manifestText(page);
    await rowAction(page, "board", "SK-001 Inlet", "details");
    await page.getByTestId("rename-input").fill("Outlet");
    await press(page, page.getByTestId("rename-save"));
    await expect(treeRow(page, "board", "SK-001 Outlet")).toBeVisible();
    await waitForMirrorRun(page, before);

    before = await manifestText(page);
    await moveTo(page, "board", "Untitled sketch", "Sketches");
    await waitForMirrorRun(page, before);
    await expectBackupState(page, "backed-up");

    const paths = [...exported(await mirrorTree(page)).keys()].sort();
    expect(paths.filter((path) => path.endsWith(".excalidraw"))).toEqual([
      `${ROOT}Pump Station/Sketches/SK-001 Outlet/SK-001 Outlet.excalidraw`,
      `${ROOT}Pump Station/Sketches/Untitled sketch/Untitled sketch.excalidraw`,
    ]);
    const dirs = (await mirrorTree(page)).dirs;
    expect(dirs).not.toContain(`${ROOT}Pump Station/Sketches/SK-001 Inlet`);
    expect(dirs).not.toContain(`${ROOT}Unfiled/Untitled sketch`);
  });

  test("a deleted board goes to _Trash, and emptying the app's Trash removes it", async ({
    page,
  }) => {
    await projectWithBoard(page);
    await leaveBoard(page);
    await linkMirror(page);
    const boardFile = "Sketches/SK-001 Inlet/SK-001 Inlet.excalidraw";

    let before = await manifestText(page);
    await deleteRow(page, "board", "SK-001 Inlet");
    await waitForMirrorRun(page, before);
    let tree = await mirrorTree(page);
    expect(tree.files[`${ROOT}Pump Station/${boardFile}`]).toBeUndefined();
    expect(tree.files[`${ROOT}_Trash/Pump Station/${boardFile}`]).toBeDefined();
    expect(tree.dirs).not.toContain(`${ROOT}Pump Station/Sketches/SK-001 Inlet`);

    before = await manifestText(page);
    await openTrash(page);
    await press(page, page.getByTestId("empty-trash"));
    await press(page, page.getByTestId("empty-trash-dialog").getByTestId("confirm-ok"));
    await expect(page.getByTestId("trash-empty")).toBeVisible();
    await waitForMirrorRun(page, before);
    tree = await mirrorTree(page);
    expect(Object.keys(tree.files).filter((path) => path.startsWith(`${ROOT}_Trash/`))).toEqual([]);
    expect(tree.dirs.filter((dir) => dir.startsWith(`${ROOT}_Trash`))).toEqual([]);
  });

  test("while the browser asks again for permission the mirror is paused, editing goes on, and a click resumes it", async ({
    page,
  }) => {
    await openEditor(page);
    const path = boardPath(page);
    await linkMirror(page);

    // As after a browser restart: the permission needs a gesture again.
    await setFolderPermission(page, "prompt");
    await page.reload();
    await waitForCanvas(page);
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "paused");
    await expect(backupStatus(page)).toContainText("Mirror paused");
    await expect(backupStatus(page)).toHaveAttribute("aria-label", /^Mirror paused · Reconnect\./);
    const paused = await manifestText(page);
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }),
    );
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "paused");
    expect(await manifestText(page)).toBe(paused);
    // The home screen says it in full.
    await leaveBoard(page);
    await expect(backupStatus(page)).toContainText("Mirror paused · Reconnect");

    // One click gives the permission back, and the change is written.
    await press(page, backupStatus(page));
    await waitForMirrorRun(page, paused);
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "current");
    await expectBackupState(page, "backed-up");
    await page.goto(path);
    await waitForCanvas(page);
  });

  test("when the browser refuses access the status shows a problem and editing goes on", async ({
    page,
  }) => {
    await openEditor(page);
    await linkMirror(page);
    await setFolderPermission(page, "denied");
    await page.reload();
    await waitForCanvas(page);
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "problem");
    await expect(backupStatus(page)).toContainText("Mirror problem");
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }),
    );
    await openBackupDialog(page);
    await expect(page.getByTestId("mirror-problem")).toContainText("refused access");
    await expect(page.getByTestId("mirror-relink")).toHaveText("Link a folder again…");

    // Unlinking stops the mirror and leaves the folder as it is.
    const tree = await mirrorTree(page);
    await press(page, page.getByTestId("mirror-unlink"));
    await expect(mirrorSection(page)).toHaveAttribute("data-mirror", "off");
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "off");
    expect(await mirrorTree(page)).toEqual(tree);
  });

  test("with two windows open exactly one writes the mirror; when it closes the other takes over", async ({
    page,
    context,
  }) => {
    await openEditor(page);
    await linkMirror(page);
    await expect(backupStatus(page)).toHaveAttribute("data-mirror-role", "runner");

    const second = await context.newPage();
    await gotoHome(second);
    await expect(backupStatus(second)).toHaveAttribute("data-mirror-role", "standby");
    await expect(backupStatus(page)).toHaveAttribute("data-mirror-role", "runner");

    // A change in the window that does not write is written by the one that does.
    const before = await manifestText(page);
    const runs = Number(await backupStatus(page).getAttribute("data-mirror-runs"));
    await createBoard(second, "project", "Unfiled", { title: "From the second window" });
    await waitForMirrorRun(page, before);
    expect(Object.keys((await mirrorTree(page)).files)).toContain(
      `${ROOT}Unfiled/From the second window/From the second window.excalidraw`,
    );
    await expect
      .poll(async () => Number(await backupStatus(page).getAttribute("data-mirror-runs")))
      .toBeGreaterThan(runs);
    await expect(backupStatus(second)).toHaveAttribute("data-mirror-runs", "0");
    await expect(backupStatus(second)).toHaveAttribute("data-mirror-role", "standby");

    await page.close();
    await expect(backupStatus(second)).toHaveAttribute("data-mirror-role", "runner");
    const later = await manifestText(second);
    await andWaitForSave(second, () =>
      drawShape(second, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }),
    );
    await waitForMirrorRun(second, later);
  });

  test("nothing is written while a pointer is down; the change is written after it is let go", async ({
    page,
  }) => {
    await openEditor(page);
    await linkMirror(page);
    // Whatever the start of the board left to write is written first.
    await page.waitForTimeout(3_000);
    const before = await manifestText(page);
    const saves = async () =>
      Number(await page.getByTestId("save-status").getAttribute("data-save-count"));
    const savedBefore = await saves();

    const box = await interactiveCanvas(page).boundingBox();
    if (!box) throw new Error("No canvas");
    await selectTool(page, "rectangle");
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.3);
    await page.mouse.down();
    for (let step = 1; step <= 10; step += 1) {
      await page.mouse.move(box.x + box.width * (0.55 + step * 0.02), box.y + box.height * 0.5);
    }
    // Held still for longer than the autosave's and the mirror's delays together: the draft is
    // saved while the pointer is down, and the mirror waits.
    await expect
      .poll(saves, { message: "the draft was saved mid-drag" })
      .toBeGreaterThan(savedBefore);
    await page.waitForTimeout(4_000);
    expect(await manifestText(page)).toBe(before);
    await page.mouse.up();
    await waitForMirrorRun(page, before);
  });

  test("a mirror folder can be imported as a copy", async ({ page }) => {
    await projectWithBoard(page);
    await leaveBoard(page);
    await linkMirror(page);
    await openBackupDialog(page);
    await chooseImport(page, "folder");
    await expect(page.getByTestId("import-dialog")).toBeVisible();
    await expect(page.getByTestId("import-summary")).toContainText("Everything: 2 projects");
    await press(page, page.getByTestId("import-confirm"));
    await expect(page.getByTestId("import-dialog")).toHaveCount(0);
    await expect(treeRow(page, "project", "Pump Station (2)")).toBeVisible();
  });
});

test.describe("STO-2 on the iPad", () => {
  test("there is no mirror; the backup status works through zip export", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "webkit", "The iPad project");
    await withoutSavePicker(page);
    await openEditor(page);
    expect(await page.evaluate(() => "showDirectoryPicker" in window)).toBe(false);
    await andWaitForSave(page, () =>
      drawShape(page, "rectangle", { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }),
    );
    await expectBackupState(page, "changes");
    await openBackupDialog(page);
    await expect(mirrorSection(page)).toHaveCount(0);
    // "Import backup" offers a ZIP file only: folders cannot be picked here.
    await press(page, page.getByTestId("import-backup"));
    await expect(page.getByTestId("menu-import-zip")).toBeVisible();
    await expect(page.getByTestId("menu-import-folder")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("import-menu")).toHaveCount(0);
    await press(page, page.getByTestId("backup-dialog-close"));
    await backUpEverything(page);
    await expectBackupState(page, "backed-up");
    await expect(backupStatus(page)).toHaveAttribute("data-mirror", "off");
  });
});
