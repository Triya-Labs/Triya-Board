import { describe, expect, it } from "vitest";
import type { BoardRecord, FolderRecord, ProjectRecord } from "../model";
import { UNFILED_PROJECT_ID } from "../model";
import type { TreeInput, TreeRow } from "../tree";
import { boardDisplayName, buildTreeRows, moveDestinations } from "../tree";
import { describeItems, itemKey, parseItemKey } from "./items";
import type { KeyPress, KeyRow } from "./keyboard";
import { addTypeAhead, parentIndex, treeKey, typeAheadTarget } from "./keyboard";
import { folderNameTaken, planMove, planTrash } from "./plan";
import { NO_SELECTION, pruneSelection, selectOnly, selectRange, toggleSelected } from "./selection";

let made = 0;
const project = (id: string, name = id, prefix = ""): ProjectRecord => ({
  id,
  name,
  numberPrefix: prefix,
  revisionScheme: "letters",
  defaultStripVariant: "minimal",
  createdAt: 0,
  updatedAt: 0,
  trashedAt: null,
});
const folder = (
  id: string,
  projectId: string,
  parentId: string | null,
  name = id,
): FolderRecord => ({
  id,
  projectId,
  parentId,
  name,
  sortKey: String(made++).padStart(6, "0"),
  createdAt: 0,
  updatedAt: 0,
  trashedAt: null,
});
const board = (
  id: string,
  projectId: string,
  folderId: string | null,
  title = id,
  number: string | null = null,
  updatedAt = 0,
): BoardRecord => ({
  id,
  projectId,
  folderId,
  title,
  number,
  stripVariant: null,
  searchText: "",
  draftHash: "",
  issuedHash: null,
  lastOpenedAt: 0,
  createdAt: made++,
  updatedAt,
  trashedAt: null,
});

const outline = (rows: readonly TreeRow[]) =>
  rows.map((row) => {
    const name =
      row.kind === "project"
        ? row.project.name
        : row.kind === "folder"
          ? `[${row.folder.name}]`
          : boardDisplayName(row.board);
    return "  ".repeat(row.depth) + name;
  });

const sample = (): TreeInput => ({
  projects: [project(UNFILED_PROJECT_ID, "Unfiled"), project("p", "Pump Station", "PS-")],
  folders: [folder("piping", "p", null, "Piping"), folder("details", "p", "piping", "Details")],
  boards: [
    board("b1", "p", "piping", "Inlet", "PS-010", 30),
    board("b2", "p", "piping", "Outlet", "PS-002", 10),
    board("b3", "p", "piping", "Bypass", null, 20),
    board("b4", "p", "details", "Flange", "PS-001", 5),
    board("loose", UNFILED_PROJECT_ID, null, "Napkin"),
  ],
});

describe("Explorer rows: sort (TREE-1, Q3)", () => {
  it("orders boards by name, by number, or by last change, always after the folders", () => {
    const input = sample();
    expect(outline(buildTreeRows(input, new Set()))).toEqual([
      "Unfiled",
      "  Napkin",
      "Pump Station",
      "  [Piping]",
      "    [Details]",
      "      PS-001 Flange",
      "    Bypass",
      "    PS-002 Outlet",
      "    PS-010 Inlet",
    ]);
    const byNumber = outline(buildTreeRows(input, new Set(), { sort: "number" }));
    expect(byNumber.slice(4)).toEqual([
      "    [Details]",
      "      PS-001 Flange",
      "    PS-002 Outlet",
      "    PS-010 Inlet",
      "    Bypass",
    ]);
    const byChange = outline(buildTreeRows(input, new Set(), { sort: "changed" }));
    expect(byChange.slice(4)).toEqual([
      "    [Details]",
      "      PS-001 Flange",
      "    PS-010 Inlet",
      "    Bypass",
      "    PS-002 Outlet",
    ]);
  });

  it("counts every board inside a place, folded or not", () => {
    const rows = buildTreeRows(sample(), new Set(["piping"]));
    const piping = rows.find((row) => row.id === "piping");
    expect(piping?.kind === "folder" && piping.boardCount).toBe(4);
    expect(rows.some((row) => row.id === "details")).toBe(false);
  });
});

describe("Explorer rows: filter (TREE-8)", () => {
  it("keeps what matches and the places it is in, unfolded", () => {
    const rows = buildTreeRows(sample(), new Set(["p", "piping"]), { filter: "flan" });
    expect(outline(rows)).toEqual([
      "Pump Station",
      "  [Piping]",
      "    [Details]",
      "      PS-001 Flange",
    ]);
  });

  it("shows everything inside a folder whose name matches, and matches numbers", () => {
    expect(outline(buildTreeRows(sample(), new Set(), { filter: "detail" }))).toEqual([
      "Pump Station",
      "  [Piping]",
      "    [Details]",
      "      PS-001 Flange",
    ]);
    expect(outline(buildTreeRows(sample(), new Set(), { filter: "ps-002" }))).toEqual([
      "Pump Station",
      "  [Piping]",
      "    PS-002 Outlet",
    ]);
  });

  it("shows nothing when nothing matches", () => {
    expect(buildTreeRows(sample(), new Set(), { filter: "zzz" })).toEqual([]);
  });
});

describe("selection (TREE-3)", () => {
  const keys = ["a", "b", "c", "d", "e"];
  it("selects one, toggles, and selects a range from the anchor", () => {
    let selection = selectOnly("b");
    selection = toggleSelected(selection, "d");
    expect([...selection.keys]).toEqual(["b", "d"]);
    selection = selectRange(selection, keys, "e");
    expect([...selection.keys]).toEqual(["d", "e"]);
    selection = selectRange(selection, keys, "a");
    expect([...selection.keys]).toEqual(["a", "b", "c", "d"]);
    selection = toggleSelected(selection, "a");
    expect([...selection.keys]).toEqual(["b", "c", "d"]);
  });

  it("survives a refresh by id: what still exists stays selected", () => {
    const selection = { keys: new Set(["board:1", "board:2"]), anchor: "board:2" };
    const pruned = pruneSelection(selection, (key) => key === "board:1");
    expect([...pruned.keys]).toEqual(["board:1"]);
    expect(pruned.anchor).toBeNull();
    expect(pruneSelection(selection, () => true)).toBe(selection);
  });

  it("names items by kind and id", () => {
    expect(parseItemKey(itemKey({ kind: "folder", id: "x:y" }))).toEqual({
      kind: "folder",
      id: "x:y",
    });
    expect(describeItems([{ kind: "board", id: "1" }])).toBe("1 board");
    expect(
      describeItems([
        { kind: "board", id: "1" },
        { kind: "folder", id: "2" },
      ]),
    ).toBe("2 items");
  });
});

describe("the keyboard (TREE-6, WAI-ARIA tree)", () => {
  const rows: KeyRow[] = [
    { key: "project:p", kind: "project", depth: 0, expanded: true, name: "Pump Station" },
    { key: "folder:f", kind: "folder", depth: 1, expanded: false, name: "Piping" },
    { key: "board:1", kind: "board", depth: 1, name: "PS-001 Flange" },
    { key: "board:2", kind: "board", depth: 1, name: "PS-002 Pump" },
    { key: "project:q", kind: "project", depth: 0, expanded: false, name: "Quarry" },
  ];
  const key = (k: string, extra: Partial<KeyPress> = {}): KeyPress => ({
    key: k,
    shift: false,
    mod: false,
    alt: false,
    ...extra,
  });

  it("walks with arrows, Home and End, and the selection follows", () => {
    expect(treeKey(rows, "folder:f", NO_SELECTION, key("ArrowDown"))).toMatchObject({
      type: "focus",
      key: "board:1",
      selection: { keys: new Set(["board:1"]) },
    });
    expect(treeKey(rows, "folder:f", NO_SELECTION, key("ArrowUp"))).toMatchObject({
      key: "project:p",
    });
    expect(treeKey(rows, "board:1", NO_SELECTION, key("Home"))).toMatchObject({ key: "project:p" });
    expect(treeKey(rows, "board:1", NO_SELECTION, key("End"))).toMatchObject({ key: "project:q" });
    // Ctrl moves the keyboard without changing the selection.
    expect(treeKey(rows, "board:1", NO_SELECTION, key("ArrowDown", { mod: true }))).toEqual({
      type: "focus",
      key: "board:2",
    });
    const range = treeKey(
      rows,
      "board:1",
      selectOnly("board:1"),
      key("ArrowDown", { shift: true }),
    );
    expect(range).toMatchObject({ selection: { keys: new Set(["board:1", "board:2"]) } });
  });

  it("opens and folds with Right and Left, and Left goes to the parent", () => {
    expect(treeKey(rows, "folder:f", NO_SELECTION, key("ArrowRight"))).toEqual({
      type: "expand",
      key: "folder:f",
    });
    expect(treeKey(rows, "project:p", NO_SELECTION, key("ArrowRight"))).toMatchObject({
      type: "focus",
      key: "folder:f",
    });
    expect(treeKey(rows, "project:p", NO_SELECTION, key("ArrowLeft"))).toEqual({
      type: "collapse",
      key: "project:p",
    });
    expect(treeKey(rows, "board:2", NO_SELECTION, key("ArrowLeft"))).toMatchObject({
      type: "focus",
      key: "project:p",
    });
    expect(parentIndex(rows, 3)).toBe(0);
    expect(parentIndex(rows, 0)).toBeNull();
  });

  it("Enter opens a board, F2 renames, Delete trashes, Shift+F10 opens the menu", () => {
    expect(treeKey(rows, "board:1", NO_SELECTION, key("Enter"))).toEqual({
      type: "open",
      key: "board:1",
    });
    expect(treeKey(rows, "folder:f", NO_SELECTION, key("Enter"))).toEqual({
      type: "expand",
      key: "folder:f",
    });
    expect(treeKey(rows, "board:1", NO_SELECTION, key("F2"))).toEqual({
      type: "rename",
      key: "board:1",
    });
    expect(treeKey(rows, "board:1", NO_SELECTION, key("Delete"))).toEqual({ type: "trash" });
    expect(treeKey(rows, "board:1", NO_SELECTION, key("F10", { shift: true }))).toEqual({
      type: "menu",
      key: "board:1",
    });
    expect(treeKey(rows, "board:1", NO_SELECTION, key("Backspace"))).toBeNull();
  });

  it("cuts, pastes, undoes and selects everything in a place", () => {
    expect(treeKey(rows, "board:1", NO_SELECTION, key("x", { mod: true }))).toEqual({
      type: "cut",
    });
    expect(treeKey(rows, "folder:f", NO_SELECTION, key("v", { mod: true }))).toEqual({
      type: "paste",
      key: "folder:f",
    });
    expect(treeKey(rows, "board:1", NO_SELECTION, key("z", { mod: true }))).toEqual({
      type: "undo",
    });
    expect(treeKey(rows, "board:1", NO_SELECTION, key("a", { mod: true }))).toMatchObject({
      type: "select",
      selection: { keys: new Set(["folder:f", "board:1", "board:2"]) },
    });
  });

  it("type-ahead finds the next row starting with the letters typed", () => {
    expect(treeKey(rows, "board:1", NO_SELECTION, key("q"))).toEqual({
      type: "type-ahead",
      char: "q",
    });
    let typed = addTypeAhead(null, "p", 0);
    expect(typeAheadTarget(rows, 0, typed.text)).toBe(1);
    typed = addTypeAhead(typed, "s", 100);
    expect(typed.text).toBe("ps");
    expect(typeAheadTarget(rows, 1, typed.text)).toBe(2);
    // Repeating a letter steps through the rows that start with it.
    expect(typeAheadTarget(rows, 1, "pp")).toBe(2);
    // A pause starts over.
    expect(addTypeAhead(typed, "q", 5_000).text).toBe("q");
    expect(typeAheadTarget(rows, 0, "zz")).toBe(-1);
  });
});

describe("move plans (TREE-4)", () => {
  const input = (): TreeInput => ({
    projects: [project(UNFILED_PROJECT_ID, "Unfiled"), project("p"), project("q")],
    folders: [
      folder("a", "p", null, "A"),
      folder("a1", "p", "a", "A1"),
      folder("a2", "p", "a1", "A2"),
      folder("qa", "q", null, "A"),
      folder("qb", "q", null, "B"),
    ],
    boards: [
      board("b1", "p", "a1"),
      board("b2", "p", null),
      board("b3", "q", "qb"),
      board("b4", UNFILED_PROJECT_ID, null),
    ],
  });

  it("moves boards from two projects in one plan", () => {
    const plan = planMove(
      input(),
      [
        { kind: "board", id: "b1" },
        { kind: "board", id: "b3" },
        { kind: "board", id: "b4" },
      ],
      { projectId: "p", folderId: "a" },
    );
    expect(plan).toEqual({ ok: true, folderIds: [], boardIds: ["b1", "b3", "b4"], unchanged: 0 });
  });

  it("moves a folder and its own child once, and leaves what is there already", () => {
    const plan = planMove(
      input(),
      [
        { kind: "folder", id: "a1" },
        { kind: "board", id: "b1" },
        { kind: "folder", id: "a2" },
        { kind: "board", id: "b2" },
      ],
      { projectId: "p", folderId: null },
    );
    expect(plan).toEqual({ ok: true, folderIds: ["a1"], boardIds: [], unchanged: 3 });
  });

  it("refuses a folder into itself or its child, a project, a gone place and a name taken", () => {
    const tree = input();
    const into = (folderId: string) =>
      planMove(tree, [{ kind: "folder", id: "a" }], { projectId: "p", folderId });
    expect(into("a")).toMatchObject({ ok: false, reason: expect.stringContaining("into itself") });
    expect(into("a2")).toMatchObject({ ok: false, reason: expect.stringContaining("into itself") });
    expect(
      planMove(tree, [{ kind: "project", id: "p" }], { projectId: "q", folderId: null }),
    ).toMatchObject({
      ok: false,
    });
    expect(
      planMove(tree, [{ kind: "board", id: "b2" }], { projectId: "gone", folderId: null }),
    ).toMatchObject({
      ok: false,
      reason: expect.stringContaining("no longer there"),
    });
    expect(
      planMove(tree, [{ kind: "board", id: "b2" }], { projectId: "q", folderId: "a" }),
    ).toMatchObject({
      ok: false,
    });
    expect(
      planMove(tree, [{ kind: "folder", id: "a" }], { projectId: "q", folderId: null }),
    ).toMatchObject({
      ok: false,
      code: "name-taken",
      name: "A",
      reason: "There is already a folder called “A” there.",
    });
    expect(
      planMove(tree, [{ kind: "board", id: "gone" }], { projectId: "q", folderId: null }),
    ).toMatchObject({
      ok: false,
    });
  });

  it("survives a circle of parents in stored data", () => {
    const tree = input();
    const circle: TreeInput = {
      ...tree,
      folders: [...tree.folders, folder("x", "p", "y", "X"), folder("y", "p", "x", "Y")],
    };
    expect(
      planMove(circle, [{ kind: "folder", id: "x" }], { projectId: "p", folderId: "y" }),
    ).toMatchObject({
      ok: false,
    });
    expect(
      planMove(circle, [{ kind: "folder", id: "x" }], { projectId: "q", folderId: null }),
    ).toEqual({
      ok: true,
      folderIds: ["x"],
      boardIds: [],
      unchanged: 0,
    });
  });

  it("offers destinations for many items, and says why the others are not", () => {
    const tree = input();
    const destinations = moveDestinations(tree, [
      { kind: "folder", id: "a1", projectId: "p", parentId: "a", name: "A1" },
      { kind: "board", projectId: "q", folderId: "qb" },
    ]);
    const why = Object.fromEntries(
      destinations.map((d) => [d.folderId ?? d.projectId, d.unavailable]),
    );
    expect(why).toMatchObject({
      a1: "inside-itself",
      a2: "inside-itself",
      a: null,
      qb: null,
      p: null,
    });
    const one = moveDestinations(tree, [
      { kind: "folder", id: "a", projectId: "p", parentId: null, name: "A" },
    ]);
    expect(one.find((d) => d.projectId === "q" && d.folderId === null)?.unavailable).toBe(
      "name-taken",
    );
    expect(one.find((d) => d.projectId === "p" && d.folderId === null)?.unavailable).toBe(
      "current",
    );
  });

  it("knows a folder name that is taken in a place, without regard to case", () => {
    expect(folderNameTaken(input(), { projectId: "q", folderId: null }, " b ")).toBe(true);
    expect(folderNameTaken(input(), { projectId: "q", folderId: null }, "B", "qb")).toBe(false);
    expect(folderNameTaken(input(), { projectId: "p", folderId: null }, "B")).toBe(false);
  });
});

describe("trash plans (TREE-5)", () => {
  const tree: TreeInput = {
    projects: [project(UNFILED_PROJECT_ID, "Unfiled"), project("p")],
    folders: [folder("a", "p", null), folder("a1", "p", "a")],
    boards: [board("b1", "p", "a1"), board("b2", "p", null), board("b3", UNFILED_PROJECT_ID, null)],
  };
  it("trashes each item once: what is inside a chosen folder or project goes with it", () => {
    expect(
      planTrash(tree, [
        { kind: "folder", id: "a" },
        { kind: "board", id: "b1" },
        { kind: "folder", id: "a1" },
        { kind: "board", id: "b3" },
      ]),
    ).toEqual({ ok: true, projectIds: [], folderIds: ["a"], boardIds: ["b3"] });
    expect(
      planTrash(tree, [
        { kind: "project", id: "p" },
        { kind: "board", id: "b2" },
      ]),
    ).toEqual({ ok: true, projectIds: ["p"], folderIds: [], boardIds: [] });
  });

  it("refuses Unfiled and items that are gone", () => {
    expect(planTrash(tree, [{ kind: "project", id: UNFILED_PROJECT_ID }])).toMatchObject({
      ok: false,
    });
    expect(planTrash(tree, [{ kind: "board", id: "gone" }])).toMatchObject({ ok: false });
    expect(planTrash(tree, [])).toMatchObject({ ok: false });
  });
});

describe("scale (TREE-12)", () => {
  /** 5 000 boards in 1 000 folders, in chains 20 deep, in 5 projects. */
  const big = (): TreeInput => {
    const projects = [project(UNFILED_PROJECT_ID, "Unfiled")];
    const folders: FolderRecord[] = [];
    const boards: BoardRecord[] = [];
    for (let p = 0; p < 5; p += 1) projects.push(project(`p${p}`, `Project ${p}`, "SK-"));
    for (let f = 0; f < 1_000; f += 1) {
      const projectId = `p${f % 5}`;
      const chainStart = f - (f % 100);
      const depth = Math.floor((f % 100) / 5);
      const parent = depth === 0 ? null : `f${chainStart + (depth - 1) * 5 + (f % 5)}`;
      folders.push(folder(`f${f}`, projectId, parent, `Folder ${f}`));
    }
    for (let b = 0; b < 5_000; b += 1) {
      const f = folders[b % 1_000] as FolderRecord;
      boards.push(board(`b${b}`, f.projectId, f.id, `Board ${b}`, `SK-${b}`, b));
    }
    return { projects, folders, boards };
  };

  it("builds every row of a big tree in well under 200 ms, in each order and with a filter", () => {
    const input = big();
    for (const options of [
      {},
      { sort: "number" as const },
      { sort: "changed" as const },
      { filter: "board 49" },
    ]) {
      const started = performance.now();
      const rows = buildTreeRows(input, new Set(), options);
      const took = performance.now() - started;
      expect(rows.length).toBeGreaterThan(0);
      expect(took).toBeLessThan(200);
    }
    const rows = buildTreeRows(input, new Set());
    expect(rows.length).toBe(6 + 1_000 + 5_000);
    expect(Math.max(...rows.filter((row) => row.kind === "folder").map((row) => row.depth))).toBe(
      20,
    );
  });

  it("answers a key and plans a move of many in well under a frame", () => {
    const input = big();
    const rows = buildTreeRows(input, new Set());
    const keyRows: KeyRow[] = rows.map((row) => ({
      key: itemKey(row),
      kind: row.kind,
      depth: row.depth,
      expanded: row.kind === "board" ? undefined : row.expanded,
      name:
        row.kind === "board"
          ? boardDisplayName(row.board)
          : row.kind === "folder"
            ? row.folder.name
            : row.project.name,
    }));
    const last = keyRows[keyRows.length - 1]?.key ?? null;
    let started = performance.now();
    treeKey(keyRows, last, NO_SELECTION, {
      key: "ArrowLeft",
      shift: false,
      mod: false,
      alt: false,
    });
    treeKey(keyRows, last, NO_SELECTION, { key: "ArrowUp", shift: true, mod: false, alt: false });
    expect(performance.now() - started).toBeLessThan(16);

    started = performance.now();
    const plan = planMove(
      input,
      input.boards.slice(0, 500).map((b) => ({ kind: "board" as const, id: b.id })),
      { projectId: "p1", folderId: null },
    );
    expect(plan.ok).toBe(true);
    expect(performance.now() - started).toBeLessThan(50);
  });
});
