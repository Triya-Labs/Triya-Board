import { describe, expect, it } from "vitest";
import type { UsedNumber } from "./numbering";
import { normaliseNumber, numberClashes, sameNumber, suggestNextNumber } from "./numbering";

describe("the next free number (DOC-2)", () => {
  it("starts at 001 under the project's prefix", () => {
    expect(suggestNextNumber("SK-", [])).toBe("SK-001");
  });

  it("is one more than the highest number in use", () => {
    expect(suggestNextNumber("SK-", ["SK-001", "SK-002"])).toBe("SK-003");
    expect(suggestNextNumber("SK-", ["SK-002", "SK-010", "SK-004"])).toBe("SK-011");
  });

  it("does not hand out a gap again", () => {
    expect(suggestNextNumber("SK-", ["SK-001", "SK-003"])).toBe("SK-004");
  });

  it("ignores numbers with another prefix or without digits", () => {
    expect(suggestNextNumber("SK-", ["DWG-009", "SK-A", "SK-", "SK-002b", "7"])).toBe("SK-001");
  });

  it("keeps the width of the numbers in use, and grows when it must", () => {
    expect(suggestNextNumber("SK-", ["SK-0007"])).toBe("SK-0008");
    expect(suggestNextNumber("SK-", ["SK-999"])).toBe("SK-1000");
    expect(suggestNextNumber("D", ["D5"])).toBe("D006");
  });

  it("matches the prefix without regard to case and keeps the project's spelling", () => {
    expect(suggestNextNumber("SK-", ["sk-004"])).toBe("SK-005");
  });

  it("suggests nothing for a project without a prefix", () => {
    expect(suggestNextNumber("", ["1", "2"])).toBeNull();
    expect(suggestNextNumber("   ", [])).toBeNull();
  });
});

describe("numbers as typed (DOC-1)", () => {
  it("are trimmed, and blank means no number", () => {
    expect(normaliseNumber("  SK-001 ")).toBe("SK-001");
    expect(normaliseNumber("SK  001")).toBe("SK 001");
    expect(normaliseNumber("   ")).toBeNull();
    expect(normaliseNumber(null)).toBeNull();
    expect(normaliseNumber(undefined)).toBeNull();
  });

  it("are the same without regard to case and spaces", () => {
    expect(sameNumber("SK-001", "sk-001 ")).toBe(true);
    expect(sameNumber("SK-001", "SK-002")).toBe(false);
    expect(sameNumber(null, null)).toBe(false);
    expect(sameNumber("SK-001", null)).toBe(false);
  });
});

describe("duplicate numbers (DOC-3)", () => {
  const used: UsedNumber[] = [
    { boardId: "a", number: "SK-001", title: "Inlet", trashed: false },
    { boardId: "b", number: "SK-002", title: "Outlet", trashed: false },
    { boardId: "c", number: "sk-002", title: "Old outlet", trashed: true },
  ];

  it("finds the boards that already carry the number, the Trash included", () => {
    expect(numberClashes("SK-002", used).map((clash) => clash.boardId)).toEqual(["b", "c"]);
    expect(numberClashes("SK-003", used)).toEqual([]);
  });

  it("does not count the board itself", () => {
    expect(numberClashes("SK-001", used, "a")).toEqual([]);
    expect(numberClashes("SK-002", used, "b").map((clash) => clash.boardId)).toEqual(["c"]);
  });

  it("a board without a number clashes with nothing", () => {
    expect(numberClashes(null, used)).toEqual([]);
  });
});
