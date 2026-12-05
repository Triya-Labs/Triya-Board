import { describe, expect, it } from "vitest";
import { SEARCH_MAX_RESULTS } from "./limits";
import type { BoardRecord } from "./model";
import { searchBoards, searchTerms } from "./search";

let opened = 100;
const board = (
  id: string,
  title: string,
  number: string | null = null,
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
  lastOpenedAt: opened--,
  createdAt: 0,
  updatedAt: 0,
  trashedAt: null,
});

const boards = [
  board("inlet", "Inlet manifold", "SK-001", "pump p-101\nflange dn150"),
  board("outlet", "Outlet header", "SK-002", "check valve\npump p-102"),
  board("notes", "Site notes", null, "manifold support at grid c4"),
  board("blank", "Untitled sketch"),
];
const ids = (query: string) => searchBoards(boards, query).map((hit) => hit.board.id);

describe("search (SRCH-1)", () => {
  it("finds a board by its title, without regard to case", () => {
    expect(ids("outlet")).toEqual(["outlet"]);
    expect(ids("OUTLET HEADER")).toEqual(["outlet"]);
    expect(searchBoards(boards, "outlet")[0]?.matched).toEqual(["title"]);
  });

  it("finds a board by its document number", () => {
    expect(ids("sk-002")).toEqual(["outlet"]);
    expect(ids("SK-00")).toEqual(["inlet", "outlet"]);
    expect(searchBoards(boards, "SK-001")[0]?.matched).toEqual(["number"]);
  });

  it("finds a board by a word written on its canvas, and shows the text around it", () => {
    const hits = searchBoards(boards, "flange");
    expect(hits.map((hit) => hit.board.id)).toEqual(["inlet"]);
    expect(hits[0]?.matched).toEqual(["text"]);
    expect(hits[0]?.snippet).toBe("pump p-101 flange dn150");
  });

  it("wants every word, each in any field", () => {
    expect(ids("pump inlet")).toEqual(["inlet"]);
    expect(ids("sk-002 valve")).toEqual(["outlet"]);
    expect(ids("pump turbine")).toEqual([]);
  });

  it("lists boards found by title or number before boards found only by canvas text", () => {
    // "manifold" is the title of one board and written on the canvas of another, which was
    // opened more recently than neither.
    expect(ids("manifold")).toEqual(["inlet", "notes"]);
    expect(searchBoards(boards, "manifold")[1]?.snippet).toBe("manifold support at grid c4");
  });

  it("lists the most recently opened first among equals", () => {
    expect(ids("pump")).toEqual(["inlet", "outlet"]);
  });

  it("finds nothing for a blank query or a word that is nowhere", () => {
    expect(ids("")).toEqual([]);
    expect(ids("   ")).toEqual([]);
    expect(ids("turbine")).toEqual([]);
    expect(searchTerms("  Pump   P-101 ")).toEqual(["pump", "p-101"]);
  });

  it("cuts a long canvas text down to the part around the word", () => {
    const long = `${"lorem ipsum ".repeat(40)}anchor bolt m20 ${"dolor sit ".repeat(40)}`;
    const [hit] = searchBoards([board("long", "Long", null, long)], "anchor");
    expect(hit?.snippet).toMatch(/^….*anchor bolt m20.*…$/);
    expect(hit?.snippet?.length).toBeLessThanOrEqual(82);
  });

  it("returns a bounded number of boards", () => {
    const many = Array.from({ length: SEARCH_MAX_RESULTS + 20 }, (_, i) => board(`b${i}`, "Same"));
    expect(searchBoards(many, "same")).toHaveLength(SEARCH_MAX_RESULTS);
  });
});
