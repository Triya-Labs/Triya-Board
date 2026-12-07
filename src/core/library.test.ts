import { describe, expect, it } from "vitest";
import {
  copyForPlacing,
  elementsBounds,
  isStarterItemId,
  itemsToAdd,
  LibraryFileError,
  normaliseItemName,
  parseLibraryFile,
  serialiseLibraryFile,
  UNNAMED_LIBRARY_ITEM,
} from "./library";
import type { StoredElement } from "./model";

const rect = (id: string, extra: Record<string, unknown> = {}): StoredElement => ({
  id,
  type: "rectangle",
  x: 0,
  y: 0,
  width: 100,
  height: 50,
  groupIds: [],
  boundElements: null,
  frameId: null,
  ...extra,
});

describe("library files (LIB-2)", () => {
  it("write a standard version 2 library that reads back the same", () => {
    const text = serialiseLibraryFile(
      [{ id: "a", name: "Pump", elements: [rect("r1")], created: 5 }],
      "https://example.test",
    );
    const document = JSON.parse(text);
    expect(document).toMatchObject({
      type: "excalidrawlib",
      version: 2,
      source: "https://example.test",
      libraryItems: [{ id: "a", status: "unpublished", name: "Pump", created: 5 }],
    });
    expect(document.files).toBeUndefined();
    expect(parseLibraryFile(text)).toEqual({
      items: [{ id: "a", name: "Pump", elements: [rect("r1")], created: 5 }],
      files: [],
    });
  });

  it("carry the pictures items show, and read them back as bytes", () => {
    const image = { id: "img", type: "image", fileId: "f1", x: 0, y: 0, width: 1, height: 1 };
    const text = serialiseLibraryFile(
      [{ id: "logo", name: "Logo", elements: [image], created: 1 }],
      "s",
      [{ id: "f1", mimeType: "image/png", dataURL: "data:image/png;base64,AQID", created: 1 }],
    );
    const parsed = parseLibraryFile(text);
    expect(parsed.files).toHaveLength(1);
    expect(parsed.files[0]?.id).toBe("f1");
    expect([...(parsed.files[0]?.bytes ?? [])]).toEqual([1, 2, 3]);
  });

  it("read version 1 files, giving items an id from their content that stays the same", () => {
    const text = JSON.stringify({ type: "excalidrawlib", version: 1, library: [[rect("r1")]] });
    const first = parseLibraryFile(text);
    expect(first.items).toHaveLength(1);
    expect(first.items[0]?.name).toBe(UNNAMED_LIBRARY_ITEM);
    expect(parseLibraryFile(text).items[0]?.id).toBe(first.items[0]?.id);
  });

  it("leave out deleted shapes, empty items and repeated ids", () => {
    const text = JSON.stringify({
      type: "excalidrawlib",
      version: 2,
      libraryItems: [
        { id: "a", elements: [rect("r1"), rect("r2", { isDeleted: true })] },
        { id: "b", elements: [rect("r3", { isDeleted: true })] },
        { id: "a", elements: [rect("r4")] },
        { id: "c", elements: [{ nonsense: true }] },
      ],
    });
    const { items } = parseLibraryFile(text);
    expect(items.map((item) => item.id)).toEqual(["a"]);
    expect(items[0]?.elements.map((element) => element.id)).toEqual(["r1"]);
  });

  it("refuse what is not a library, saying why", () => {
    expect(() => parseLibraryFile("not json")).toThrow(LibraryFileError);
    expect(() => parseLibraryFile(JSON.stringify({ type: "excalidraw", elements: [] }))).toThrow(
      /drawing, not a library/,
    );
    expect(() => parseLibraryFile(JSON.stringify({ type: "excalidrawlib" }))).toThrow(
      /no list of items/,
    );
    expect(() =>
      parseLibraryFile(JSON.stringify({ type: "excalidrawlib", version: 3, libraryItems: [] })),
    ).toThrow(/newer format/);
  });
});

describe("merging items by id", () => {
  it("skips items the library has and repeats within what comes in", () => {
    const result = itemsToAdd(["a"], [{ id: "a" }, { id: "b" }, { id: "b" }, { id: "c" }]);
    expect(result.add.map((item) => item.id)).toEqual(["b", "c"]);
    expect(result.skipped).toBe(2);
  });
});

describe("item names", () => {
  it("are one trimmed line, and blank becomes Untitled item", () => {
    expect(normaliseItemName("  North \n arrow ")).toBe("North arrow");
    expect(normaliseItemName("   ")).toBe(UNNAMED_LIBRARY_ITEM);
    expect(normaliseItemName(undefined)).toBe(UNNAMED_LIBRARY_ITEM);
    expect(normaliseItemName("x".repeat(500))).toHaveLength(120);
  });

  it("tell starter items from the user's own", () => {
    expect(isStarterItemId("triya-starter-north-arrow")).toBe(true);
    expect(isStarterItemId("a1b2")).toBe(false);
  });
});

describe("placing an item on a board", () => {
  let counter = 0;
  const newId = () => {
    counter += 1;
    return `new-${counter}`;
  };

  it("gives every element, group and binding a new id and keeps them connected", () => {
    counter = 0;
    const elements: StoredElement[] = [
      rect("box", {
        groupIds: ["g1"],
        boundElements: [
          { id: "label", type: "text" },
          { id: "arrow", type: "arrow" },
        ],
        customData: { triya: { v: 1, kind: "balloon", n: 3 } },
        index: "a0",
        version: 7,
      }),
      { id: "label", type: "text", x: 10, y: 10, containerId: "box", groupIds: ["g1"] },
      {
        id: "arrow",
        type: "arrow",
        x: 100,
        y: 25,
        points: [
          [0, 0],
          [50, 0],
        ],
        startBinding: { elementId: "box", focus: 0, gap: 1 },
        endBinding: { elementId: "elsewhere", focus: 0, gap: 1 },
        groupIds: [],
        frameId: "a-frame-not-in-the-item",
      },
    ];
    const copies = copyForPlacing(elements, { x: 0, y: 0 }, newId);
    const [box, label, arrow] = copies;
    const ids = copies.map((element) => element.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids.some((id) => ["box", "label", "arrow"].includes(id))).toBe(false);
    expect(label?.containerId).toBe(box?.id);
    expect(box?.boundElements).toEqual([
      { id: label?.id, type: "text" },
      { id: arrow?.id, type: "arrow" },
    ]);
    expect(arrow?.startBinding).toEqual({ elementId: box?.id, focus: 0, gap: 1 });
    expect(arrow?.endBinding).toBeNull();
    expect(arrow?.frameId).toBeNull();
    expect(box?.groupIds).toEqual(label?.groupIds);
    expect(box?.groupIds).not.toEqual(["g1"]);
    // Excalidraw gives a new element its place in the order and its version itself.
    expect(box && "index" in box).toBe(false);
    expect(box && "version" in box).toBe(false);
    // Triya Board's own data stays: a balloon is renumbered by the board's rule.
    expect(box?.customData).toEqual({ triya: { v: 1, kind: "balloon", n: 3 } });
  });

  it("centres the copy on the point asked for", () => {
    counter = 0;
    const copies = copyForPlacing(
      [rect("a", { x: 1000, y: 1000 }), rect("b", { x: 1100, y: 1050 })],
      { x: 0, y: 0 },
      newId,
    );
    expect(elementsBounds(copies)).toEqual({ minX: -100, minY: -50, maxX: 100, maxY: 50 });
  });

  it("measures lines by their points", () => {
    expect(
      elementsBounds([
        {
          id: "l",
          type: "line",
          x: 10,
          y: 10,
          points: [
            [0, 0],
            [-20, 30],
          ],
        },
      ]),
    ).toEqual({ minX: -10, minY: 10, maxX: 10, maxY: 40 });
  });
});
