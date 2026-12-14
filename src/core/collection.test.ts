import { describe, expect, it } from "vitest";
import type { LatestIssue } from "./collection";
import {
  boardsInPlace,
  clampPaneWidth,
  DEFAULT_SORT,
  filterBoards,
  highlightParts,
  isCollectionSort,
  issueState,
  nextSort,
  shortDateKind,
  sortBoards,
} from "./collection";
import type { BoardRecord, FolderRecord } from "./model";

const folder = (id: string, projectId: string, parentId: string | null): FolderRecord => ({
  id,
  projectId,
  parentId,
  name: id,
  sortKey: id,
  createdAt: 0,
  updatedAt: 0,
  trashedAt: null,
});

const board = (id: string, fields: Partial<BoardRecord> = {}): BoardRecord => ({
  id,
  projectId: "p",
  folderId: null,
  title: id,
  number: null,
  stripVariant: null,
  searchText: "",
  draftHash: "d",
  issuedHash: null,
  lastOpenedAt: 0,
  createdAt: 0,
  updatedAt: 0,
  trashedAt: null,
  ...fields,
});

const issue = (label: string, date = "2026-12-01"): LatestIssue => ({ label, date });

describe("issue state (UI-18)", () => {
  it("tells issued, changed since issue and never issued apart, as the Explorer's chip does", () => {
    expect(issueState(board("a", { issuedHash: "d" }), issue("A"))).toBe("issued");
    expect(issueState(board("a", { issuedHash: "x" }), issue("A"))).toBe("draft");
    expect(issueState(board("a"), undefined)).toBe("never");
    // Every revision withdrawn: no live issue, whatever the hash says.
    expect(issueState(board("a", { issuedHash: "d" }), undefined)).toBe("never");
  });

  it("filters by it", () => {
    const boards = [
      board("issued", { issuedHash: "d" }),
      board("draft", { issuedHash: "x" }),
      board("never"),
    ];
    const issues = new Map([
      ["issued", issue("A")],
      ["draft", issue("B")],
    ]);
    const ids = (filter: Parameters<typeof filterBoards>[1]) =>
      filterBoards(boards, filter, issues).map((b) => b.id);
    expect(ids("all")).toEqual(["issued", "draft", "never"]);
    expect(ids("issued")).toEqual(["issued"]);
    expect(ids("draft")).toEqual(["draft"]);
    expect(ids("never")).toEqual(["never"]);
  });
});

describe("boards in a place (UI-18)", () => {
  const folders = [folder("f1", "p", null), folder("f2", "p", "f1"), folder("g", "p", null)];
  const boards = [
    board("root", { lastOpenedAt: 1 }),
    board("in-f1", { folderId: "f1", lastOpenedAt: 5 }),
    board("in-f2", { folderId: "f2", lastOpenedAt: 3 }),
    board("in-g", { folderId: "g", lastOpenedAt: 4 }),
    board("other", { projectId: "q", lastOpenedAt: 2 }),
  ];
  const ids = (place: Parameters<typeof boardsInPlace>[0], recent = 10) =>
    boardsInPlace(place, boards, folders, recent).map((b) => b.id);

  it("holds everything below a folder, subfolders included", () => {
    expect(ids({ kind: "folder", id: "f1" })).toEqual(["in-f1", "in-f2"]);
    expect(ids({ kind: "folder", id: "f2" })).toEqual(["in-f2"]);
  });

  it("holds every board of a project", () => {
    expect(ids({ kind: "project", id: "p" })).toEqual(["root", "in-f1", "in-f2", "in-g"]);
  });

  it("holds the boards opened last under Recent, and all of them under All boards", () => {
    expect(ids({ kind: "recent" }, 3)).toEqual(["in-f1", "in-g", "in-f2"]);
    expect(ids({ kind: "all" })).toHaveLength(5);
  });
});

describe("sorting the collection (UI-18)", () => {
  const issues = new Map([
    ["b", issue("A", "2026-11-30")],
    ["c", issue("C", "2026-12-10")],
  ]);
  const boards = [
    board("a", { number: "PL-010", title: "Pump", lastOpenedAt: 3, updatedAt: 1 }),
    board("b", { number: "PL-002", title: "valve", lastOpenedAt: 1, updatedAt: 3 }),
    board("c", { number: null, title: "Area", lastOpenedAt: 2, updatedAt: 2 }),
  ];
  const ids = (key: Parameters<typeof nextSort>[1], descending: boolean) =>
    sortBoards(boards, { key, descending }, { issues, placeOf: (b) => b.id }).map((b) => b.id);

  it("starts with the boards opened last", () => {
    expect(DEFAULT_SORT).toEqual({ key: "opened", descending: true });
    expect(ids("opened", true)).toEqual(["a", "c", "b"]);
  });

  it("orders numbers as people read them, boards without one last either way", () => {
    expect(ids("number", false)).toEqual(["b", "a", "c"]);
    expect(ids("number", true)).toEqual(["a", "b", "c"]);
  });

  it("orders titles without regard to case", () => {
    expect(ids("title", false)).toEqual(["c", "a", "b"]);
  });

  it("orders by the latest issue's date, boards never issued last", () => {
    expect(ids("issued", true)).toEqual(["c", "b", "a"]);
    expect(ids("issued", false)).toEqual(["b", "c", "a"]);
  });

  it("orders by last change", () => {
    expect(ids("changed", true)).toEqual(["b", "c", "a"]);
  });

  it("turns an order round when it is chosen again, and starts others their own way", () => {
    expect(nextSort({ key: "number", descending: false }, "number")).toEqual({
      key: "number",
      descending: true,
    });
    expect(nextSort({ key: "number", descending: true }, "opened")).toEqual({
      key: "opened",
      descending: true,
    });
    expect(nextSort(DEFAULT_SORT, "title")).toEqual({ key: "title", descending: false });
  });

  it("accepts only a stored order it knows", () => {
    expect(isCollectionSort({ key: "number", descending: false })).toBe(true);
    expect(isCollectionSort({ key: "size", descending: false })).toBe(false);
    expect(isCollectionSort({ key: "number" })).toBe(false);
    expect(isCollectionSort(null)).toBe(false);
  });
});

describe("short dates (UI-18)", () => {
  const now = new Date(2026, 11, 14, 13, 44).getTime();
  it("says Today, Yesterday, a day this year or a day in another year", () => {
    expect(shortDateKind(new Date(2026, 11, 14, 0, 1).getTime(), now).kind).toBe("today");
    expect(shortDateKind(new Date(2026, 11, 13, 23, 59).getTime(), now).kind).toBe("yesterday");
    expect(shortDateKind(new Date(2026, 11, 11).getTime(), now).kind).toBe("this-year");
    expect(shortDateKind(new Date(2025, 11, 31).getTime(), now).kind).toBe("other-year");
  });

  it("finds yesterday across the start of a month and a year", () => {
    const newYear = new Date(2027, 0, 1, 9).getTime();
    expect(shortDateKind(new Date(2026, 11, 31, 18).getTime(), newYear).kind).toBe("yesterday");
  });
});

describe("highlighting what a search found (SRCH-1, UI-18)", () => {
  it("marks every match of every word, without regard to case", () => {
    expect(highlightParts("Flange and FLANGE", ["flange"])).toEqual([
      { text: "Flange", match: true },
      { text: " and ", match: false },
      { text: "FLANGE", match: true },
    ]);
  });

  it("joins overlapping and touching matches", () => {
    expect(highlightParts("PL-204", ["pl-", "-204"])).toEqual([{ text: "PL-204", match: true }]);
    expect(highlightParts("abcdef", ["abc", "def"])).toEqual([{ text: "abcdef", match: true }]);
  });

  it("leaves text without a match as it is", () => {
    expect(highlightParts("Pump", ["valve"])).toEqual([{ text: "Pump", match: false }]);
    expect(highlightParts("", ["valve"])).toEqual([]);
  });
});

describe("the pane width (UI-18)", () => {
  const limits = { min: 240, max: 320, initial: 272 };
  it("stays inside its limits, and starts at the default when nothing usable is kept", () => {
    expect(clampPaneWidth(100, limits)).toBe(240);
    expect(clampPaneWidth(999, limits)).toBe(320);
    expect(clampPaneWidth(300.4, limits)).toBe(300);
    expect(clampPaneWidth("300", limits)).toBe(272);
    expect(clampPaneWidth(Number.NaN, limits)).toBe(272);
  });
});
