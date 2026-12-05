import { describe, expect, it } from "vitest";
import {
  REVISION_TABLE_MAX_ROWS,
  REVISION_TABLE_ROW_MM,
  TITLE_STRIP_CELL_MM,
  TITLE_STRIP_HEIGHT_MM,
  TITLE_STRIP_INSET_MM,
  TITLE_STRIP_MAX_LINES,
  TITLE_STRIP_VALUE_PT,
} from "@/core/limits";
import type { StripVariant } from "@/core/model";
import type { Rect } from "@/core/sheets";
import { mmToUnits, paperSize, ptToUnits } from "@/core/sheets";
import { FONT_FAMILY_CLEAN } from "@/core/style";
import { readTriyaMeta } from "@/core/triyaMeta";
import { FAKE_LINE_HEIGHT, fakeMeasure, stripFields } from "./testSupport";
import type { StripElement, StripFields, StripRevision, StripSheet } from "./titleStrip";
import {
  fitText,
  NO_REVISION,
  NOT_TO_SCALE,
  stripElementId,
  stripGroupId,
  stripRoomMm,
  titleStripElements,
} from "./titleStrip";

const A3 = paperSize("A3", "landscape");
const A4 = paperSize("A4", "portrait");

function sheet(changes: Partial<StripSheet> & { scale?: number } = {}): StripSheet {
  const scale = changes.scale ?? 1;
  return {
    id: "s1",
    rect: { x: 100, y: 50, width: A3.width * scale, height: A3.height * scale },
    scale,
    number: 1,
    total: 1,
    ...changes,
  };
}

function strip(
  variant: StripVariant = "minimal",
  fields: StripFields = stripFields(),
  on: StripSheet = sheet(),
  revisions: readonly StripRevision[] = [],
): StripElement[] {
  const elements = titleStripElements(on, fields, variant, { measure: fakeMeasure, revisions });
  if (!elements) throw new Error("The strip could not be measured");
  return elements;
}

const partOf = (element: StripElement): string => {
  const meta = readTriyaMeta(element);
  if (meta?.kind !== "titleStrip") throw new Error(`${element.id} is not a strip part`);
  return meta.part;
};
const parts = (elements: readonly StripElement[]) => elements.map(partOf);
const byPart = (elements: readonly StripElement[], part: string): StripElement => {
  const found = elements.find((element) => partOf(element) === part);
  if (!found) throw new Error(`The strip has no part ${part}`);
  return found;
};
const textOf = (elements: readonly StripElement[], part: string) => byPart(elements, part).text;
const right = (element: StripElement) => element.x + element.width;
const bottom = (element: StripElement) => element.y + element.height;

function expectInside(elements: readonly StripElement[], rect: Rect): void {
  for (const element of elements) {
    expect(element.x, element.id).toBeGreaterThanOrEqual(rect.x);
    expect(element.y, element.id).toBeGreaterThanOrEqual(rect.y);
    expect(right(element), element.id).toBeLessThanOrEqual(rect.x + rect.width + 1e-6);
    expect(bottom(element), element.id).toBeLessThanOrEqual(rect.y + rect.height + 1e-6);
  }
}

describe("titleStripElements: the minimal strip (TTL-1, TTL-2)", () => {
  it("has a box, a label and a value for every field, and a rule between the cells", () => {
    expect(parts(strip())).toEqual([
      "frame",
      "label:project",
      "field:project",
      "rule:title",
      "label:title",
      "field:title",
      "rule:number",
      "label:number",
      "field:number",
      "rule:revision",
      "label:revision",
      "field:revision",
      "rule:date",
      "label:date",
      "field:date",
      "rule:sheet",
      "label:sheet",
      "field:sheet",
      "rule:author",
      "label:author",
      "field:author",
      "rule:scale",
      "label:scale",
      "field:scale",
    ]);
  });

  it("is filled in from the board: project, title, number, revision, date, sheet, author, NTS", () => {
    const elements = strip("minimal", stripFields(), sheet({ number: 2, total: 5 }));
    expect(textOf(elements, "field:project")).toBe("Pump Station");
    expect(textOf(elements, "field:title")).toBe("Strainer arrangement");
    expect(textOf(elements, "field:number")).toBe("SK-001");
    expect(textOf(elements, "field:revision")).toBe(NO_REVISION);
    expect(textOf(elements, "field:date")).toBe("2026-12-05");
    expect(textOf(elements, "field:sheet")).toBe("2 of 5");
    expect(textOf(elements, "label:sheet")).toBe("SHEET");
    expect(textOf(elements, "field:author")).toBe("S. Patil");
    expect(textOf(elements, "field:scale")).toBe(NOT_TO_SCALE);
  });

  it("is made of rectangles, lines and text only", () => {
    expect(new Set(strip("minimal-with-revisions").map((element) => element.type))).toEqual(
      new Set(["rectangle", "line", "text"]),
    );
  });

  it("locks every part, tags it, groups it and puts it on the sheet's frame", () => {
    for (const element of strip("minimal-with-revisions")) {
      expect(element.locked, element.id).toBe(true);
      expect(element.frameId, element.id).toBe("s1");
      expect(element.groupIds, element.id).toEqual([stripGroupId("s1")]);
      expect(readTriyaMeta(element), element.id).toEqual({
        v: 1,
        kind: "titleStrip",
        sheetId: "s1",
        part: partOf(element),
      });
    }
  });

  it("derives each part's id from the sheet and the part, so it is the same every time", () => {
    const elements = strip();
    for (const element of elements) {
      expect(element.id).toBe(stripElementId("s1", partOf(element)));
    }
    expect(new Set(elements.map((element) => element.id)).size).toBe(elements.length);
    expect(strip()).toEqual(elements);
  });

  it("lies along the bottom edge, inside the sheet, a fixed distance from its edges", () => {
    const on = sheet();
    const elements = strip("minimal", stripFields(), on);
    const frame = byPart(elements, "frame");
    const inset = mmToUnits(TITLE_STRIP_INSET_MM);
    expect(frame.x).toBeCloseTo(on.rect.x + inset, 6);
    expect(right(frame)).toBeCloseTo(on.rect.x + on.rect.width - inset, 6);
    expect(bottom(frame)).toBeCloseTo(on.rect.y + on.rect.height - inset, 6);
    expect(frame.height).toBeCloseTo(mmToUnits(TITLE_STRIP_HEIGHT_MM), 6);
    expectInside(elements, on.rect);
  });

  it("keeps every text inside the strip's box, and every rule as high as the box", () => {
    const elements = strip();
    const frame = byPart(elements, "frame");
    for (const element of elements) {
      if (element.type === "text") expectInside([element], frame);
      if (element.type === "line") {
        expect(element.y).toBeCloseTo(frame.y, 6);
        expect(element.points).toEqual([
          [0, 0],
          [0, frame.height],
        ]);
      }
    }
  });

  it("writes text in the clean font with the size Excalidraw would measure", () => {
    const value = byPart(strip(), "field:title");
    const fontSize = ptToUnits(TITLE_STRIP_VALUE_PT);
    expect(value.fontFamily).toBe(FONT_FAMILY_CLEAN);
    expect(value.fontSize).toBeCloseTo(fontSize, 6);
    expect(value.lineHeight).toBe(FAKE_LINE_HEIGHT);
    expect(value.originalText).toBe(value.text);
    expect(value.width).toBeCloseTo("Strainer arrangement".length * fontSize * 0.5, 6);
    expect(value.height).toBeCloseTo(fontSize * FAKE_LINE_HEIGHT, 6);
  });

  it("is nothing at all for the variant none", () => {
    expect(strip("none")).toEqual([]);
    expect(stripRoomMm("none")).toBe(0);
    expect(stripRoomMm("minimal")).toBe(TITLE_STRIP_INSET_MM + TITLE_STRIP_HEIGHT_MM);
  });

  it("cannot be made while the text cannot be measured", () => {
    const made = titleStripElements(sheet(), stripFields(), "minimal", {
      measure: () => undefined,
    });
    expect(made).toBeUndefined();
  });
});

describe("titleStripElements: fields that are left out (TTL-2)", () => {
  const cellsOf = (elements: readonly StripElement[]) =>
    parts(elements)
      .filter((part) => part.startsWith("label:"))
      .map((part) => part.replace("label:", ""));

  it("leaves the number out when the board has none", () => {
    for (const number of [null, "", "  "]) {
      const elements = strip("minimal", stripFields({ number }));
      expect(cellsOf(elements)).not.toContain("number");
      expect(parts(elements)).not.toContain("rule:number");
      expect(parts(elements)).not.toContain("field:number");
    }
  });

  it("leaves the project out for a board in Unfiled", () => {
    const elements = strip("minimal", stripFields({ project: null }));
    expect(cellsOf(elements)).toEqual([
      "title",
      "number",
      "revision",
      "date",
      "sheet",
      "author",
      "scale",
    ]);
    // The title is now the first cell, and has no rule on its left.
    expect(parts(elements)).not.toContain("rule:title");
  });

  it("leaves the author out when no name was given", () => {
    const elements = strip("minimal", stripFields({ author: null }));
    expect(cellsOf(elements)).not.toContain("author");
    expect(parts(elements)).not.toContain("rule:author");
  });

  it("closes up: the cells still fill the strip from edge to edge, with no empty box", () => {
    const full = strip();
    const bare = strip("minimal", stripFields({ project: null, number: null, author: null }));
    const frame = byPart(bare, "frame");
    expect(frame).toEqual(byPart(full, "frame"));
    expect(cellsOf(bare)).toEqual(["title", "revision", "date", "sheet", "scale"]);
    // One rule fewer than cells, every one inside the box, and each cell has its value.
    const rules = bare.filter((element) => element.type === "line");
    expect(rules).toHaveLength(4);
    for (const cell of cellsOf(bare)) expect(parts(bare)).toContain(`field:${cell}`);
    // The title starts at the left edge and has taken the room of what was left out.
    expect(byPart(bare, "label:title").x).toBeLessThan(byPart(full, "label:title").x);
    expect(byPart(bare, "rule:revision").x).toBeGreaterThan(byPart(full, "rule:revision").x);
    // The last cell still ends at the strip's right edge.
    expect(byPart(bare, "rule:scale").x + mmToUnits(TITLE_STRIP_CELL_MM.scale)).toBeCloseTo(
      right(frame),
      6,
    );
    expect(byPart(bare, "rule:scale").x).toBeCloseTo(byPart(full, "rule:scale").x, 6);
  });

  it("moves nothing but the value when a value changes", () => {
    const before = strip();
    const after = strip("minimal", stripFields({ title: "Valve chamber" }));
    const changed = after.filter((element, index) => {
      return JSON.stringify(element) !== JSON.stringify(before[index]);
    });
    expect(parts(changed)).toEqual(["field:title"]);
  });
});

describe("titleStripElements: the sheet scale", () => {
  it("prints at the same height for k = 1 and k = 2", () => {
    for (const variant of ["minimal", "minimal-with-revisions"] as const) {
      const one = strip(variant, stripFields(), sheet({ scale: 1 }));
      const two = strip(variant, stripFields(), sheet({ scale: 2 }));
      const printed = (elements: StripElement[], scale: number) =>
        byPart(elements, "frame").height / scale;
      expect(printed(two, 2)).toBeCloseTo(printed(one, 1), 6);
      expect(printed(one, 1)).toBeCloseTo(mmToUnits(TITLE_STRIP_HEIGHT_MM), 6);
    }
  });

  it("scales every size by k: boxes, text, line weights and the distance from the edge", () => {
    const one = strip("minimal-with-revisions", stripFields(), sheet({ scale: 1 }));
    const two = strip("minimal-with-revisions", stripFields(), sheet({ scale: 2 }));
    const origin = sheet().rect;
    expect(parts(two)).toEqual(parts(one));
    two.forEach((element, index) => {
      const small = one[index];
      if (!small) throw new Error("The strips differ in length");
      expect(element.width, element.id).toBeCloseTo(small.width * 2, 6);
      expect(element.height, element.id).toBeCloseTo(small.height * 2, 6);
      expect(element.x - origin.x, element.id).toBeCloseTo((small.x - origin.x) * 2, 6);
      expect(element.y - origin.y, element.id).toBeCloseTo((small.y - origin.y) * 2, 6);
      if (element.type === "text") {
        expect(element.fontSize, element.id).toBeCloseTo((small.fontSize ?? 0) * 2, 6);
        expect(element.text).toBe(small.text);
      } else {
        expect(element.strokeWidth, element.id).toBe(2);
        expect(small.strokeWidth, small.id).toBe(1);
      }
    });
  });
});

describe("titleStripElements: long values", () => {
  const longTitle =
    "General arrangement of the raw water intake pumping station with the strainer upstream of pump P-101 and the bypass line";

  it("wraps the title to a second line and then cuts it short with an ellipsis", () => {
    const on: StripSheet = {
      ...sheet(),
      rect: { x: 0, y: 0, width: A4.width, height: A4.height },
    };
    const elements = strip("minimal", stripFields({ title: longTitle }), on);
    const title = byPart(elements, "field:title");
    const lines = String(title.text).split("\n");
    expect(lines).toHaveLength(TITLE_STRIP_MAX_LINES);
    expect(lines[0]).toBe("General arrangement of the raw");
    expect(lines[1]?.endsWith("…")).toBe(true);
    // What is shown is the start of the title, broken at a space.
    expect(longTitle.startsWith(`${lines[0]} ${lines[1]?.slice(0, -1)}`)).toBe(true);
    // It stays in its cell: left of the next rule, and inside the strip's box.
    expect(right(title)).toBeLessThan(byPart(elements, "rule:number").x);
    expectInside([title], byPart(elements, "frame"));
  });

  it("does the same for a long project name, number and author", () => {
    const long = "Northern Regional Water Supply Improvement Programme Phase Two";
    const elements = strip(
      "minimal",
      stripFields({
        project: long,
        number: "NRWSIP-P2-MECH-GA-000123-REV-SUPERSEDED",
        author: long,
      }),
      { ...sheet(), rect: { x: 0, y: 0, width: A4.width, height: A4.height } },
    );
    const frame = byPart(elements, "frame");
    for (const field of ["project", "number", "author"]) {
      const value = byPart(elements, `field:${field}`);
      expect(String(value.text).split("\n").length, field).toBeLessThanOrEqual(2);
      expect(String(value.text).endsWith("…"), field).toBe(true);
      expectInside([value], frame);
    }
    expect(right(byPart(elements, "field:project"))).toBeLessThan(byPart(elements, "rule:title").x);
  });

  it("never grows outside the sheet, whatever the values and the paper", () => {
    const huge = "W".repeat(400);
    const fields = stripFields({ project: huge, title: huge, number: huge, author: huge });
    const revisions = Array.from({ length: 30 }, (_, index) => ({
      label: huge,
      date: huge,
      description: `${index} ${huge}`,
    }));
    for (const paper of [A4, A3, paperSize("A4", "landscape"), paperSize("Letter", "portrait")]) {
      for (const scale of [1, 1.7]) {
        const rect = { x: -40, y: 12, width: paper.width * scale, height: paper.height * scale };
        const elements = strip(
          "minimal-with-revisions",
          fields,
          { ...sheet(), rect, scale },
          revisions,
        );
        expectInside(elements, rect);
      }
    }
  });
});

describe("titleStripElements: the revision table (TTL-1)", () => {
  const revisions: StripRevision[] = [
    { label: "A", date: "2026-11-02", description: "Issued for review" },
    { label: "B", date: "2026-12-01", description: "Strainer moved upstream" },
  ];
  const tableParts = (elements: readonly StripElement[]) =>
    parts(elements).filter((part) => part.startsWith("rev:"));

  it("is on Sheet 1 only", () => {
    expect(
      tableParts(strip("minimal-with-revisions", stripFields(), sheet({ total: 3 }))),
    ).not.toEqual([]);
    for (const number of [2, 3]) {
      const elements = strip("minimal-with-revisions", stripFields(), sheet({ number, total: 3 }));
      expect(tableParts(elements)).toEqual([]);
      // The strip itself is the same as the minimal one.
      expect(parts(elements)).toEqual(parts(strip("minimal")));
    }
  });

  it("is not part of the minimal strip", () => {
    expect(tableParts(strip("minimal", stripFields(), sheet(), revisions))).toEqual([]);
  });

  it("shows its headings and one empty row while nothing has been issued", () => {
    const elements = strip("minimal-with-revisions");
    expect(tableParts(elements)).toEqual([
      "rev:frame",
      "rev:rule:date",
      "rev:rule:description",
      "rev:head:revision",
      "rev:head:date",
      "rev:head:description",
      "rev:line:1",
    ]);
    expect(textOf(elements, "rev:head:revision")).toBe("REV");
    expect(textOf(elements, "rev:head:date")).toBe("DATE");
    expect(textOf(elements, "rev:head:description")).toBe("DESCRIPTION");
    // Two rows high: the headings and the empty row.
    expect(byPart(elements, "rev:frame").height).toBeCloseTo(
      2 * mmToUnits(REVISION_TABLE_ROW_MM),
      6,
    );
  });

  it("lists label, date and description of each revision, oldest first", () => {
    const elements = strip("minimal-with-revisions", stripFields(), sheet(), revisions);
    expect(textOf(elements, "rev:cell:1:revision")).toBe("A");
    expect(textOf(elements, "rev:cell:1:date")).toBe("2026-11-02");
    expect(textOf(elements, "rev:cell:1:description")).toBe("Issued for review");
    expect(textOf(elements, "rev:cell:2:revision")).toBe("B");
    expect(textOf(elements, "rev:cell:2:description")).toBe("Strainer moved upstream");
    expect(byPart(elements, "rev:frame").height).toBeCloseTo(
      3 * mmToUnits(REVISION_TABLE_ROW_MM),
      6,
    );
    expect(byPart(elements, "rev:cell:2:revision").y).toBeGreaterThan(
      byPart(elements, "rev:cell:1:revision").y,
    );
  });

  it("stands on the right end of the strip, sharing its edge", () => {
    const elements = strip("minimal-with-revisions", stripFields(), sheet(), revisions);
    const frame = byPart(elements, "frame");
    const table = byPart(elements, "rev:frame");
    expect(bottom(table)).toBeCloseTo(frame.y, 6);
    expect(right(table)).toBeCloseTo(right(frame), 6);
    expect(table.width).toBeLessThanOrEqual(frame.width);
  });

  it("lists the latest revisions when there are more than it has rows for", () => {
    const many = Array.from({ length: REVISION_TABLE_MAX_ROWS + 3 }, (_, index) => ({
      label: `P${index + 1}`,
      date: "2026-12-05",
      description: `Change ${index + 1}`,
    }));
    const elements = strip("minimal-with-revisions", stripFields(), sheet(), many);
    expect(textOf(elements, "rev:cell:1:revision")).toBe("P4");
    expect(textOf(elements, `rev:cell:${REVISION_TABLE_MAX_ROWS}:revision`)).toBe(
      `P${REVISION_TABLE_MAX_ROWS + 3}`,
    );
    expect(parts(elements)).not.toContain(`rev:line:${REVISION_TABLE_MAX_ROWS + 1}`);
  });
});

describe("fitText", () => {
  // Every character is one unit wide.
  const width = (text: string) => Array.from(text).length;

  it("leaves text that fits alone, and runs white space together", () => {
    expect(fitText("Pump room", 20, 2, width)).toEqual(["Pump room"]);
    expect(fitText("  Pump \n room  ", 20, 2, width)).toEqual(["Pump room"]);
    expect(fitText("   ", 20, 2, width)).toEqual([]);
  });

  it("wraps at a space", () => {
    expect(fitText("Pump room layout", 10, 2, width)).toEqual(["Pump room", "layout"]);
  });

  it("cuts the last line short with an ellipsis", () => {
    expect(fitText("Pump room layout and sections", 10, 2, width)).toEqual([
      "Pump room",
      "layout an…",
    ]);
    expect(fitText("Pump room layout", 10, 1, width)).toEqual(["Pump room…"]);
  });

  it("does not leave a space before the ellipsis", () => {
    expect(fitText("Pump room layout", 6, 1, width)).toEqual(["Pump…"]);
  });

  it("breaks a word that is too long for a line", () => {
    expect(fitText("ABCDEFGHIJKLMNOP", 6, 2, width)).toEqual(["ABCDEF", "GHIJK…"]);
    expect(fitText("AB CDEFGHIJKLMN", 6, 3, width)).toEqual(["AB", "CDEFGH", "IJKLMN"]);
  });

  it("does not cut a character outside the basic plane in half", () => {
    expect(fitText("😀😀😀😀😀😀", 3, 1, width)).toEqual(["😀😀…"]);
  });

  it("still returns something when not even the ellipsis fits", () => {
    expect(fitText("Pump", 0.5, 1, width)).toEqual(["…"]);
  });
});
