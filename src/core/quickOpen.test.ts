import { describe, expect, it } from "vitest";
import { QUICK_OPEN_MAX_RESULTS } from "./limits";
import type { BoardRecord } from "./model";
import { moveActive, quickOpenList } from "./quickOpen";

const board = (
  id: string,
  title: string,
  number: string | null,
  lastOpenedAt: number,
  searchText = "",
): BoardRecord => ({
  id,
  projectId: "p",
  folderId: null,
  title,
  number,
  stripVariant: null,
  searchText,
  draftHash: "",
  issuedHash: null,
  lastOpenedAt,
  createdAt: 0,
  updatedAt: 0,
  trashedAt: null,
});

// Most recently opened first, as `boards.listRecent()` gives them.
const boards = [
  board("site", "Site plan", "SP-001", 50),
  board("pump", "Pump room", "SP-010", 40, "pump p-101 at grid sp-001"),
  board("bridge", "Bridge deck", "SP-0011", 30),
  board("deck", "Deck SP-001 notes", null, 20),
  board("sketch", "Untitled sketch", null, 10),
];
const ids = (query: string, current: string | null = "site") =>
  quickOpenList(boards, query, current).map((entry) => entry.board.id);

describe("quick open (TREE-14)", () => {
  it("lists the recent boards, without the open one, when nothing is typed", () => {
    expect(ids("")).toEqual(["pump", "bridge", "deck", "sketch"]);
    expect(ids("   ")).toEqual(["pump", "bridge", "deck", "sketch"]);
    expect(ids("", null)).toEqual(["site", "pump", "bridge", "deck", "sketch"]);
    expect(quickOpenList(boards, "", "site")[0]?.matched).toEqual([]);
  });

  it("puts the board whose number is the query first, then numbers that start with it", () => {
    // Every board has "sp-001" somewhere; the number that is exactly it wins, and the open board
    // is found too.
    expect(ids("sp-001")).toEqual(["site", "bridge", "deck", "pump"]);
    expect(ids("SP-0011")).toEqual(["bridge"]);
  });

  it("keeps search's order otherwise: names before canvas text, recent first", () => {
    expect(ids("pump")).toEqual(["pump"]);
    expect(ids("p-101")).toEqual(["pump"]);
    expect(quickOpenList(boards, "p-101", null)[0]?.matched).toEqual(["text"]);
    expect(quickOpenList(boards, "p-101", null)[0]?.snippet).toContain("p-101");
    expect(ids("deck")).toEqual(["bridge", "deck"]);
    expect(ids("nothing like it")).toEqual([]);
  });

  it("lists at most QUICK_OPEN_MAX_RESULTS boards", () => {
    const many = Array.from({ length: QUICK_OPEN_MAX_RESULTS + 20 }, (_, index) =>
      board(`b${index}`, `Board ${index}`, null, 1000 - index),
    );
    expect(quickOpenList(many, "", null)).toHaveLength(QUICK_OPEN_MAX_RESULTS);
    expect(quickOpenList(many, "board", null)).toHaveLength(QUICK_OPEN_MAX_RESULTS);
  });

  it("moves the highlighted row with the arrow keys, wrapping round", () => {
    expect(moveActive(-1, 3, 1)).toBe(0);
    expect(moveActive(-1, 3, -1)).toBe(2);
    expect(moveActive(0, 3, 1)).toBe(1);
    expect(moveActive(2, 3, 1)).toBe(0);
    expect(moveActive(0, 3, -1)).toBe(2);
    expect(moveActive(0, 0, 1)).toBe(-1);
  });
});
