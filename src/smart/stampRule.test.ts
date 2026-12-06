import { describe, expect, it } from "vitest";
import type { SceneElement } from "@/core/sheets";
import { findSheets, listSheets, ptToUnits, rectOf } from "@/core/sheets";
import type { SheetMeta } from "@/core/triyaMeta";
import { readTriyaMeta } from "@/core/triyaMeta";
import type { ReconcileContext } from "./reconcile";
import { reconcile } from "./reconcile";
import { addPdfSheets, addSheet, removeSheet } from "./sheetOps";
import { MARKED_UP, stampSize } from "./stamp";
import { shapeElement, stripContext, stripFields } from "./testSupport";
import { stampElementId } from "./titleStrip";

type AnyElement = SceneElement & { readonly [key: string]: unknown };

const context = (changes: Parameters<typeof stripFields>[0] = {}): ReconcileContext => ({
  strip: stripContext({ fields: stripFields(changes) }),
});

/** A page of 500 × 300 mm: no named size. */
const ODD_PAGE = { width: (500 * 72) / 25.4, height: (300 * 72) / 25.4 };
const A4_PAGE = { width: (210 * 72) / 25.4, height: (297 * 72) / 25.4 };

const rectFor = (page: { width: number; height: number }, x = 0) => ({
  x,
  y: 0,
  width: ptToUnits(page.width),
  height: ptToUnits(page.height),
});

/** A board with one sheet made from a PDF page and one ordinary sheet. */
function board(known: ReconcileContext = context()): readonly SceneElement[] {
  const withPage = addPdfSheets(
    [shapeElement("pump", 300, 300)],
    [{ id: "p", backgroundId: "p-bg", fileId: "file-1", paper: ODD_PAGE, rect: rectFor(ODD_PAGE) }],
    known,
  );
  return addSheet(
    withPage,
    {
      id: "s",
      size: "A3",
      orientation: "landscape",
      rect: { x: 4000, y: 0, width: 1587, height: 1123 },
    },
    known,
  );
}

const kindOf = (element: SceneElement) => readTriyaMeta(element)?.kind;
const stampOf = (elements: readonly SceneElement[], sheetId: string) =>
  elements.filter((element) => {
    const meta = readTriyaMeta(element);
    return meta?.kind === "stamp" && meta.sheetId === sheetId;
  }) as AnyElement[];
const part = (elements: readonly SceneElement[], sheetId: string, name: string): AnyElement => {
  const found = elements.find((element) => element.id === stampElementId(sheetId, name));
  if (!found) throw new Error(`Sheet ${sheetId} has no stamp part ${name}`);
  return found as AnyElement;
};
const sheetRect = (elements: readonly SceneElement[], id: string) => {
  const sheet = elements.find((element) => element.id === id);
  if (!sheet) throw new Error(`no sheet ${id}`);
  return rectOf(sheet);
};

describe("sheets made from PDF pages (IN-3)", () => {
  it("have the page's exact size, a locked picture of the page behind them, and come last", () => {
    const elements = board();
    const sheets = listSheets(elements);
    expect(sheets.map((sheet) => sheet.id)).toEqual(["p", "s"]);
    const pdfSheet = sheets[0];
    expect(pdfSheet?.paper.width).toBeCloseTo(ODD_PAGE.width, 6);
    expect(pdfSheet?.paper.height).toBeCloseTo(ODD_PAGE.height, 6);
    expect(pdfSheet?.fromPdf).toBe(true);
    expect(pdfSheet?.label).toBe("500 × 300 mm");
    const background = elements.find((element) => element.id === "p-bg") as AnyElement;
    expect(background).toMatchObject({
      type: "image",
      fileId: "file-1",
      locked: true,
      frameId: "p",
      ...rectOf(elements.find((element) => element.id === "p") as SceneElement),
    });
    expect(kindOf(background)).toBe("sheetBackground");
  });

  it("are added in order after the sheets already there", () => {
    const first = board();
    const next = addPdfSheets(
      first,
      [
        {
          id: "q1",
          backgroundId: "q1-bg",
          fileId: "f2",
          paper: A4_PAGE,
          rect: rectFor(A4_PAGE, 9000),
        },
        {
          id: "q2",
          backgroundId: "q2-bg",
          fileId: "f3",
          paper: A4_PAGE,
          rect: rectFor(A4_PAGE, 9900),
        },
      ],
      context(),
    );
    expect(findSheets(next).map((sheet) => sheet.element.id)).toEqual(["p", "s", "q1", "q2"]);
    expect(listSheets(next)[2]?.label).toBe("A4 portrait");
  });

  it("keep the picture on the sheet when the sheet is moved or scaled", () => {
    const elements = board();
    const moved = elements.map((element) =>
      element.id === "p" ? { ...element, x: element.x + 500, y: element.y - 70 } : element,
    );
    const settled = reconcile(moved, context()).elements;
    const background = settled.find((element) => element.id === "p-bg");
    expect(background && rectOf(background)).toEqual(sheetRect(settled, "p"));

    const grown = settled.map((element) =>
      element.id === "p"
        ? { ...element, width: element.width * 2, height: element.height * 2 }
        : element,
    );
    const regrown = reconcile(grown, context()).elements;
    const picture = regrown.find((element) => element.id === "p-bg");
    expect(picture && rectOf(picture)).toEqual(sheetRect(regrown, "p"));
  });

  it("put back a picture that was unlocked or turned", () => {
    const elements = board().map((element) =>
      element.id === "p-bg" ? { ...element, locked: false, angle: 0.3 } : element,
    );
    const settled = reconcile(elements, context()).elements as AnyElement[];
    expect(settled.find((element) => element.id === "p-bg")).toMatchObject({
      locked: true,
      angle: 0,
    });
  });

  it("leave a picture whose sheet was removed as it is", () => {
    const elements = removeSheet(board(), "p", context());
    const picture = elements.find((element) => element.id === "p-bg") as AnyElement;
    expect(picture).toBeDefined();
    const again = reconcile(elements, context());
    expect(again.changed).toBe(false);
  });
});

describe("the stamp (TTL-4)", () => {
  it("is on a sheet made from a PDF page instead of a title strip, and not on other sheets", () => {
    const elements = board();
    expect(stampOf(elements, "p").length).toBeGreaterThan(0);
    expect(stampOf(elements, "s")).toEqual([]);
    const strips = elements.filter((element) => {
      const meta = readTriyaMeta(element);
      return meta?.kind === "titleStrip" && meta.sheetId === "p";
    });
    expect(strips).toEqual([]);
    // The ordinary sheet has its strip, and counts the PDF sheet in "X of Y".
    const sheetField = elements.find(
      (element) => element.id === "s:strip:field:sheet",
    ) as AnyElement;
    expect(sheetField.text).toBe("2 of 2");
  });

  it("says number, revision, date and MARKED-UP", () => {
    const elements = board(context({ number: "SK-014", revision: "B", date: "2026-12-06" }));
    expect(part(elements, "p", "field:number").text).toBe("SK-014");
    expect(part(elements, "p", "field:revision").text).toBe("B");
    expect(part(elements, "p", "field:date").text).toBe("2026-12-06");
    expect(part(elements, "p", "mark").text).toBe(MARKED_UP);
  });

  it("leaves the number out when it is blank", () => {
    const elements = board(context({ number: null }));
    expect(elements.some((element) => element.id === stampElementId("p", "field:number"))).toBe(
      false,
    );
    expect(part(elements, "p", "field:revision").text).toBe("–");
  });

  it("starts in the bottom-right corner, inside the sheet, unlocked and grouped", () => {
    const elements = board();
    const frame = part(elements, "p", "frame");
    const sheet = sheetRect(elements, "p");
    expect(frame.x + frame.width).toBeLessThan(sheet.x + sheet.width);
    expect(frame.y + frame.height).toBeLessThan(sheet.y + sheet.height);
    expect(frame.x).toBeGreaterThan(sheet.x + sheet.width / 2);
    expect(frame.y).toBeGreaterThan(sheet.y + sheet.height / 2);
    for (const element of stampOf(elements, "p")) {
      expect(element.locked).toBe(false);
      expect(element.groupIds).toEqual(["p:stamp"]);
      expect(element.frameId).toBe("p");
    }
  });

  it("stays where it was dragged, as a whole", () => {
    const elements = board();
    const moved = elements.map((element) =>
      readTriyaMeta(element)?.kind === "stamp"
        ? { ...element, x: element.x - 900, y: element.y - 300 }
        : element,
    );
    const settled = reconcile(moved, context()).elements;
    expect(part(settled, "p", "frame").x).toBeCloseTo(part(elements, "p", "frame").x - 900, 6);
    expect(part(settled, "p", "mark").y).toBeCloseTo(part(elements, "p", "mark").y - 300, 6);
    expect(reconcile(settled, context()).changed).toBe(false);
  });

  it("snaps back inside its sheet when dropped over the edge or outside it", () => {
    const elements = board();
    const sheet = sheetRect(elements, "p");
    for (const [dx, dy] of [
      [600, 0],
      [5000, 5000],
      [-9000, -200],
    ] as const) {
      const moved = elements.map((element) =>
        readTriyaMeta(element)?.kind === "stamp"
          ? { ...element, x: element.x + dx, y: element.y + dy, frameId: null }
          : element,
      );
      const settled = reconcile(moved, context()).elements;
      const frame = part(settled, "p", "frame");
      expect(frame.x).toBeGreaterThanOrEqual(sheet.x - 1e-9);
      expect(frame.y).toBeGreaterThanOrEqual(sheet.y - 1e-9);
      expect(frame.x + frame.width).toBeLessThanOrEqual(sheet.x + sheet.width + 1e-9);
      expect(frame.y + frame.height).toBeLessThanOrEqual(sheet.y + sheet.height + 1e-9);
      for (const element of stampOf(settled, "p")) expect(element.frameId).toBe("p");
    }
  });

  it("puts back edited text, and a part moved by itself", () => {
    const elements = board();
    const edited = elements.map((element) => {
      if (element.id === stampElementId("p", "mark"))
        return { ...element, text: "APPROVED", originalText: "APPROVED" };
      if (element.id === stampElementId("p", "field:date"))
        return { ...element, x: element.x + 300 };
      return element;
    });
    const settled = reconcile(edited, context()).elements;
    expect(part(settled, "p", "mark").text).toBe(MARKED_UP);
    expect(part(settled, "p", "field:date").x).toBeCloseTo(part(elements, "p", "field:date").x, 6);
  });

  it("is made again when deleted, and removed when its sheet goes", () => {
    const elements = board();
    const without = elements.filter((element) => readTriyaMeta(element)?.kind !== "stamp");
    expect(stampOf(reconcile(without, context()).elements, "p").length).toBe(
      stampOf(elements, "p").length,
    );
    const removed = removeSheet(elements, "p", context());
    expect(stampOf(removed, "p")).toEqual([]);
  });

  it("is left as it is until the board's data is known", () => {
    const elements = board();
    const edited = elements.map((element) =>
      element.id === stampElementId("p", "mark") ? { ...element, text: "X" } : element,
    );
    expect(reconcile(edited, {}).elements).toBe(edited);
    const without = addPdfSheets(
      [],
      [{ id: "z", backgroundId: "z-bg", fileId: "f", paper: A4_PAGE, rect: rectFor(A4_PAGE) }],
    );
    expect(stampOf(without, "z")).toEqual([]);
  });

  it("prints at the same size whatever the sheet scale", () => {
    const fields = stripFields();
    const one = stampSize(fields, 1);
    const two = stampSize(fields, 2);
    expect(two.width).toBeCloseTo(one.width * 2, 6);
    const elements = board();
    const grown = reconcile(
      elements.map((element) =>
        element.id === "p"
          ? { ...element, width: element.width * 2, height: element.height * 2 }
          : element,
      ),
      context(),
    ).elements;
    expect(part(grown, "p", "frame").width).toBeCloseTo(part(elements, "p", "frame").width * 2, 6);
  });

  it("is idempotent", () => {
    const elements = board();
    expect(reconcile(elements, context()).changed).toBe(false);
  });

  it("goes when the sheet is no longer made from a PDF page", () => {
    const elements = board().map((element) => {
      if (element.id !== "p") return element;
      const meta = readTriyaMeta(element) as SheetMeta;
      const { paper: _paper, source: _source, ...rest } = meta;
      return { ...element, customData: { triya: rest } };
    });
    const settled = reconcile(elements, context()).elements;
    expect(stampOf(settled, "p")).toEqual([]);
  });
});
