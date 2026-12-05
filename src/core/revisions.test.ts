import { describe, expect, it } from "vitest";
import type { SchemeSettings } from "./revisions";
import {
  inIssueOrder,
  isDuplicateLabel,
  isRevisionDate,
  isRevisionScheme,
  labelAt,
  labelProblem,
  latestRevision,
  lettersAt,
  lettersIndex,
  nextLabel,
  nextSeq,
  normaliseDescription,
  normaliseLabel,
  parseCustomLabels,
  REVISION_SCHEMES,
  withdrawnRestoreProblem,
} from "./revisions";

const letters: SchemeSettings = { scheme: "letters" };
const numbers: SchemeSettings = { scheme: "numbers" };
const pNumbers: SchemeSettings = { scheme: "p-numbers" };
const custom: SchemeSettings = { scheme: "custom", customLabels: ["Draft", "IFR", "IFC"] };

/** Issues `count` revisions one after another, always taking the suggestion. */
function sequence(settings: SchemeSettings, count: number): (string | null)[] {
  const issued: string[] = [];
  const labels: (string | null)[] = [];
  for (let i = 0; i < count; i += 1) {
    const label = nextLabel(settings, issued);
    labels.push(label);
    if (label === null) break;
    issued.push(label);
  }
  return labels;
}

describe("revision schemes (REV-3)", () => {
  it("offers A-B-C, 0-1-2, P1-P2 and custom", () => {
    expect(REVISION_SCHEMES.map((choice) => choice.name)).toEqual([
      "A-B-C",
      "0-1-2",
      "P1-P2",
      "Custom",
    ]);
    expect(isRevisionScheme("letters")).toBe(true);
    expect(isRevisionScheme("roman")).toBe(false);
  });

  it("A-B-C runs A, B, … Z, AA, AB", () => {
    const labels = sequence(letters, 28);
    expect(labels.slice(0, 3)).toEqual(["A", "B", "C"]);
    expect(labels.slice(24)).toEqual(["Y", "Z", "AA", "AB"]);
    expect(lettersAt(51)).toBe("AZ");
    expect(lettersAt(52)).toBe("BA");
    expect(lettersAt(701)).toBe("ZZ");
    expect(lettersAt(702)).toBe("AAA");
  });

  it("letters and their positions convert both ways", () => {
    for (const index of [0, 1, 25, 26, 27, 51, 52, 701, 702, 18_277]) {
      expect(lettersIndex(lettersAt(index))).toBe(index);
    }
    expect(lettersIndex("a")).toBeUndefined();
    expect(lettersIndex("A1")).toBeUndefined();
    expect(lettersIndex("")).toBeUndefined();
  });

  it("0-1-2 runs 0, 1, 2", () => {
    expect(sequence(numbers, 12)).toEqual([
      "0",
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
      "11",
    ]);
  });

  it("P1-P2 runs P1, P2, … P10", () => {
    const labels = sequence(pNumbers, 10);
    expect(labels.slice(0, 2)).toEqual(["P1", "P2"]);
    expect(labels[9]).toBe("P10");
  });

  it("a custom list is followed in order and then has nothing more to suggest", () => {
    expect(sequence(custom, 5)).toEqual(["Draft", "IFR", "IFC", null]);
    expect(labelAt(custom, 1)).toBe("IFR");
    expect(labelAt(custom, 3)).toBeNull();
    expect(nextLabel({ scheme: "custom" }, [])).toBeNull();
    expect(nextLabel({ scheme: "custom", customLabels: [] }, [])).toBeNull();
  });

  it("labelAt gives the label at a position, and nothing for a bad position", () => {
    expect(labelAt(letters, 0)).toBe("A");
    expect(labelAt(numbers, 0)).toBe("0");
    expect(labelAt(pNumbers, 0)).toBe("P1");
    expect(labelAt(letters, -1)).toBeNull();
    expect(labelAt(letters, 1.5)).toBeNull();
  });
});

describe("the next label continues the board's own sequence (REV-10)", () => {
  it("a board issued A, B that moves to a 0-1-2 project is offered C", () => {
    expect(nextLabel(numbers, ["A", "B"])).toBe("C");
  });

  it("a board issued 0, 1 that moves to an A-B-C project is offered 2", () => {
    expect(nextLabel(letters, ["0", "1"])).toBe("2");
  });

  it("a board issued P1, P2 that moves to an A-B-C project is offered P3", () => {
    expect(nextLabel(letters, ["P1", "P2"])).toBe("P3");
  });

  it("a number keeps its leading zeros and its prefix", () => {
    expect(nextLabel(letters, ["01"])).toBe("02");
    expect(nextLabel(letters, ["T-09"])).toBe("T-10");
  });

  it("a hand-typed label that fits no sequence falls back to the project's scheme", () => {
    expect(nextLabel(letters, ["For tender"])).toBe("B");
    expect(nextLabel(numbers, ["Issued", "Final"])).toBe("2");
  });

  it("a custom list continues after the label issued last, also when one was skipped", () => {
    expect(nextLabel(custom, ["Draft"])).toBe("IFR");
    expect(nextLabel(custom, ["IFR"])).toBe("IFC");
    expect(nextLabel(custom, ["draft "])).toBe("IFR");
  });

  it("a board from a custom project keeps going in a scheme its label fits", () => {
    expect(nextLabel(custom, ["A"])).toBe("B");
  });

  it("after a withdrawn revision the freed label is offered again (REV-6)", () => {
    // A, B, C were issued and C was withdrawn.
    expect(nextLabel(letters, ["A", "B"])).toBe("C");
  });
});

describe("duplicate labels (REV-3)", () => {
  it("never suggests a label the board already has", () => {
    // B was typed by hand as the first label, then A.
    expect(nextLabel(letters, ["B", "A"])).toBe("C");
    expect(nextLabel(numbers, ["1", "2", "0"])).toBe("3");
    expect(nextLabel(custom, ["IFR", "Draft"])).toBe("IFC");
    expect(nextLabel(custom, ["IFC", "IFR", "Draft"])).toBeNull();
  });

  it("compares labels without regard to case or surrounding spaces", () => {
    expect(isDuplicateLabel("a", ["A", "B"])).toBe(true);
    expect(isDuplicateLabel(" B ", ["A", "B"])).toBe(true);
    expect(isDuplicateLabel("C", ["A", "B"])).toBe(false);
    expect(isDuplicateLabel("A", [])).toBe(false);
  });
});

describe("typing a custom list", () => {
  it("splits at commas and line breaks, and drops blanks and repeats", () => {
    expect(parseCustomLabels("Draft, IFR ,IFC")).toEqual(["Draft", "IFR", "IFC"]);
    expect(parseCustomLabels("T1\nT2\n\nT3,")).toEqual(["T1", "T2", "T3"]);
    expect(parseCustomLabels("A, a, B,  For   tender ")).toEqual(["A", "B", "For tender"]);
    expect(parseCustomLabels("  ,, ")).toEqual([]);
  });
});

describe("what a revision records (REV-4)", () => {
  it("keeps a label trimmed and on one line", () => {
    expect(normaliseLabel("  b ")).toBe("b");
    expect(normaliseLabel("Issued  for\nreview")).toBe("Issued for review");
    expect(normaliseLabel("x".repeat(100))).toHaveLength(40);
  });

  it("keeps a description trimmed and on one line", () => {
    expect(normaliseDescription("  Issued for\n comment ")).toBe("Issued for comment");
    expect(normaliseDescription("x".repeat(1000))).toHaveLength(300);
  });

  it("takes a date as YYYY-MM-DD and only a day that exists", () => {
    expect(isRevisionDate("2026-12-05")).toBe(true);
    expect(isRevisionDate("2028-02-29")).toBe(true);
    expect(isRevisionDate("2026-02-29")).toBe(false);
    expect(isRevisionDate("2026-13-01")).toBe(false);
    expect(isRevisionDate("5.12.2026")).toBe(false);
    expect(isRevisionDate("2026-12-05T10:00:00Z")).toBe(false);
    expect(isRevisionDate("")).toBe(false);
  });

  it("says what is wrong with a label, in words", () => {
    expect(labelProblem("C", ["A", "B"])).toBeNull();
    expect(labelProblem("   ", ["A"])).toMatch(/Give the revision a label/);
    expect(labelProblem(" b ", ["A", "B"])).toBe(
      "This board already has a Rev b. Choose another label.",
    );
  });
});

describe("a board's sequence", () => {
  const a = { seq: 1, label: "A" };
  const b = { seq: 2, label: "B" };
  const c = { seq: 3, label: "C" };

  it("is ordered by when each revision was issued", () => {
    expect(inIssueOrder([c, a, b])).toEqual([a, b, c]);
    expect(latestRevision([b, c, a])).toBe(c);
    expect(latestRevision([])).toBeUndefined();
  });

  it("gives the next revision the place after the latest", () => {
    expect(nextSeq([])).toBe(1);
    expect(nextSeq([a, b])).toBe(3);
    // After a withdrawal the place is taken again.
    expect(nextSeq([a])).toBe(2);
  });

  it("lets a withdrawn revision back only as the latest and with a free label (REV-6)", () => {
    expect(withdrawnRestoreProblem(b, [a])).toBeNull();
    expect(withdrawnRestoreProblem(a, [])).toBeNull();
    // B was withdrawn and a new B issued since.
    expect(withdrawnRestoreProblem(b, [a, { seq: 2, label: "b" }])).toMatch(/new Rev B/);
    // B was withdrawn and C issued since.
    expect(withdrawnRestoreProblem(b, [a, { seq: 2, label: "C" }])).toMatch(
      /later revision, Rev C/,
    );
  });
});
