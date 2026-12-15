import { describe, expect, it } from "vitest";
import type { BoardRecord, FolderRecord, ProjectRecord } from "./model";
import { UNFILED_PROJECT_ID } from "./model";
import type { TreeRow } from "./tree";
import {
  boardDisplayName,
  buildTreeRows,
  compareNames,
  folderSubtree,
  isInsideFolder,
  locationPath,
  moveDestinations,
} from "./tree";

const project = (id: string, name: string): ProjectRecord => ({
  id,
  name,
  numberPrefix: "",
  revisionScheme: "letters",
  defaultStripVariant: "minimal",
  createdAt: 0,
  updatedAt: 0,
  trashedAt: null,
});

let made = 0;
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
  updatedAt: 0,
  trashedAt: null,
});

const unfiled = project(UNFILED_PROJECT_ID, "Unfiled");
const pump = project("pump", "Pump Station");

/** Rows as indented text, which reads like the tree on screen. */
function outline(rows: readonly TreeRow[]): string[] {
  return rows.map((row) => {
    const name =
      row.kind === "project"
        ? row.project.name
        : row.kind === "folder"
          ? `[${row.folder.name}]`
          : boardDisplayName(row.board);
    return "  ".repeat(row.depth) + name;
  });
}

describe("the project tree (ORG-1)", () => {
  it("lists Unfiled first, then projects by name, with folders before boards", () => {
    const rows = buildTreeRows(
      {
        projects: [pump, project("alpha", "alpha plant"), unfiled],
        folders: [
          folder("sketches", "pump", null, "Sketches"),
          folder("calcs", "pump", null, "Calcs"),
        ],
        boards: [
          board("b1", "pump", null, "Overview"),
          board("b2", "pump", "sketches", "Inlet", "SK-002"),
          board("b3", "pump", "sketches", "Outlet", "SK-001"),
          board("b4", UNFILED_PROJECT_ID, null, "Scratch"),
        ],
      },
      new Set(),
    );
    expect(outline(rows)).toEqual([
      "Unfiled",
      "  Scratch",
      "alpha plant",
      "Pump Station",
      "  [Calcs]",
      "  [Sketches]",
      "    SK-001 Outlet",
      "    SK-002 Inlet",
      "  Overview",
    ]);
  });

  it("nests folders to any depth", () => {
    const folders: FolderRecord[] = [];
    for (let level = 0; level < 500; level += 1) {
      folders.push(folder(`f${level}`, "pump", level === 0 ? null : `f${level - 1}`));
    }
    const rows = buildTreeRows(
      { projects: [pump], folders, boards: [board("deep", "pump", "f499")] },
      new Set(),
    );
    expect(rows).toHaveLength(502);
    expect(rows[500]).toMatchObject({ kind: "folder", id: "f499", depth: 500 });
    expect(rows[501]).toMatchObject({ kind: "board", id: "deep", depth: 501 });
    expect(rows[0]).toMatchObject({ kind: "project", boardCount: 1 });
  });

  it("hides what is inside a folded project or folder, and still counts its boards", () => {
    const input = {
      projects: [pump],
      folders: [folder("a", "pump", null), folder("b", "pump", "a")],
      boards: [board("x", "pump", "b"), board("y", "pump", null)],
    };
    expect(outline(buildTreeRows(input, new Set(["a"])))).toEqual(["Pump Station", "  [a]", "  y"]);
    const folded = buildTreeRows(input, new Set(["pump"]));
    expect(outline(folded)).toEqual(["Pump Station"]);
    expect(folded[0]).toMatchObject({ expanded: false, boardCount: 2 });
    const rows = buildTreeRows(input, new Set());
    expect(rows.find((row) => row.id === "a")).toMatchObject({ expanded: true, boardCount: 1 });
  });

  it("marks a project or folder with nothing inside as empty, filtered or not", () => {
    const input = {
      projects: [pump, project("bare", "Bare")],
      folders: [
        folder("a", "pump", null),
        folder("b", "pump", "a"),
        folder("c", "pump", null),
        folder("d", "pump", null),
      ],
      boards: [board("x", "pump", "d")],
    };
    const empty = (rows: readonly TreeRow[]) =>
      rows.flatMap((row) => (row.kind !== "board" && row.empty ? [row.id] : []));
    // "a" holds only a folder and "d" only a board: neither is empty. "b" and "c" hold nothing.
    expect(empty(buildTreeRows(input, new Set()))).toEqual(["bare", "b", "c"]);
    // Folded, a folder still says whether it has anything to unfold.
    expect(empty(buildTreeRows(input, new Set(["a", "d"])))).toEqual(["bare", "c"]);
    // With a filter, what is shown of a folder does not decide it: "Bare" and "b" match.
    expect(empty(buildTreeRows(input, new Set(), { filter: "b" }))).toEqual(["bare", "b"]);
    expect(buildTreeRows(input, new Set(), { filter: "b" }).map((row) => row.id)).toEqual([
      "bare",
      "pump",
      "a",
      "b",
    ]);
  });

  it("orders names without regard to case and by the numbers in them", () => {
    expect(["Sheet 10", "sheet 2", "Alpha", "beta"].sort(compareNames)).toEqual([
      "Alpha",
      "beta",
      "sheet 2",
      "Sheet 10",
    ]);
  });

  it("shows an item whose parent is gone, or in another project, at the root of its project", () => {
    const rows = buildTreeRows(
      {
        projects: [pump, unfiled],
        folders: [
          folder("orphan", "pump", "gone"),
          folder("child", "pump", "orphan"),
          folder("elsewhere", UNFILED_PROJECT_ID, "orphan"),
        ],
        boards: [board("lost", "pump", "gone"), board("crossed", UNFILED_PROJECT_ID, "orphan")],
      },
      new Set(),
    );
    expect(outline(rows)).toEqual([
      "Unfiled",
      "  [elsewhere]",
      "  crossed",
      "Pump Station",
      "  [orphan]",
      "    [child]",
      "  lost",
    ]);
  });

  it("survives a circle of parents: every folder is still shown once", () => {
    const rows = buildTreeRows(
      {
        projects: [pump],
        folders: [folder("a", "pump", "b"), folder("b", "pump", "a"), folder("c", "pump", "a")],
        boards: [board("x", "pump", "c")],
      },
      new Set(),
    );
    expect(outline(rows)).toEqual(["Pump Station", "  [a]", "    [c]", "      x", "  [b]"]);
  });
});

describe("a folder and everything below it", () => {
  const folders = [
    folder("a", "pump", null),
    folder("b", "pump", "a"),
    folder("c", "pump", "b"),
    folder("other", "pump", null),
  ];
  const boards = [
    board("in-a", "pump", "a"),
    board("in-c", "pump", "c"),
    board("in-other", "pump", "other"),
    board("at-root", "pump", null),
  ];

  it("is the folder, its folders at every depth, and their boards", () => {
    expect(folderSubtree(folders, boards, "a")).toEqual({
      folderIds: ["a", "b", "c"],
      boardIds: ["in-a", "in-c"],
    });
    expect(folderSubtree(folders, boards, "c")).toEqual({ folderIds: ["c"], boardIds: ["in-c"] });
  });

  it("knows what is inside a folder", () => {
    expect(isInsideFolder(folders, "a", "a")).toBe(true);
    expect(isInsideFolder(folders, "a", "c")).toBe(true);
    expect(isInsideFolder(folders, "c", "a")).toBe(false);
    expect(isInsideFolder(folders, "a", "other")).toBe(false);
  });

  it("ends on a circle of parents", () => {
    const circle = [folder("a", "pump", "b"), folder("b", "pump", "a")];
    expect(folderSubtree(circle, [], "a").folderIds).toEqual(["a", "b"]);
  });
});

describe("a place in words", () => {
  const folders = [folder("s", "pump", null, "Sketches"), folder("p", "pump", "s", "Piping")];

  it("is the project and the folders down to the place", () => {
    expect(locationPath([pump], folders, "pump", "p")).toBe("Pump Station / Sketches / Piping");
    expect(locationPath([pump], folders, "pump", null)).toBe("Pump Station");
    expect(locationPath([unfiled], [], UNFILED_PROJECT_ID, null)).toBe("Unfiled");
  });

  it("stops at a folder that is gone", () => {
    expect(locationPath([pump], folders, "pump", "gone")).toBe("Pump Station");
  });
});

describe("where something can be moved to (ORG-2)", () => {
  const input = {
    projects: [unfiled, pump],
    folders: [folder("a", "pump", null), folder("b", "pump", "a"), folder("z", "pump", null)],
    boards: [],
  };
  const summary = (moving: Parameters<typeof moveDestinations>[1]) =>
    moveDestinations(input, moving).map(
      (place) =>
        `${"  ".repeat(place.depth)}${place.name}${place.unavailable ? ` (${place.unavailable})` : ""}`,
    );

  it("offers every project and folder, except where the board already is", () => {
    expect(summary({ kind: "board", projectId: "pump", folderId: "a" })).toEqual([
      "Unfiled",
      "Pump Station",
      "  a (current)",
      "    b",
      "  z",
    ]);
    expect(summary({ kind: "board", projectId: UNFILED_PROJECT_ID, folderId: null })).toEqual([
      "Unfiled (current)",
      "Pump Station",
      "  a",
      "    b",
      "  z",
    ]);
  });

  it("does not let a folder go into itself or below itself", () => {
    expect(summary({ kind: "folder", id: "a", projectId: "pump", parentId: null })).toEqual([
      "Unfiled",
      "Pump Station (current)",
      "  a (inside-itself)",
      "    b (inside-itself)",
      "  z",
    ]);
  });
});
