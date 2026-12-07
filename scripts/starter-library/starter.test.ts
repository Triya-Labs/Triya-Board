import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isStarterItemId, parseLibraryFile } from "../../src/core/library.ts";
import { STARTER_ITEMS } from "./items.ts";

/**
 * The bundled starter library (LIB-1): the file `make.ts` wrote must hold the items written in
 * `items.ts`, in the clean style, each one grouped so it moves as one. Run
 * `npm run library:starter` after changing `items.ts`.
 */
const text = readFileSync(
  new URL("../../src/features/library/starter.excalidrawlib", import.meta.url),
  "utf8",
);
const parsed = parseLibraryFile(text);

describe("the starter library (LIB-1)", () => {
  it("holds the items of items.ts, named, in their order", () => {
    expect(parsed.items.map((item) => [item.id, item.name])).toEqual(
      STARTER_ITEMS.map((item) => [item.id, item.name]),
    );
    expect(parsed.items.length).toBeGreaterThanOrEqual(8);
    expect(parsed.items.every((item) => isStarterItemId(item.id))).toBe(true);
    expect(parsed.files).toEqual([]);
  });

  it("is a standard library file that marks its items as shipped with the app", () => {
    const document = JSON.parse(text) as Record<string, unknown>;
    expect(document.type).toBe("excalidrawlib");
    expect(document.version).toBe(2);
    const items = document.libraryItems as { status: string }[];
    expect(items.every((item) => item.status === "published")).toBe(true);
  });

  it("draws every item in the clean style, grouped, with no picture and nothing measured", () => {
    for (const item of parsed.items) {
      expect(item.elements.length, item.name).toBeGreaterThan(0);
      const groups = new Set(item.elements.map((element) => JSON.stringify(element.groupIds)));
      expect(groups.size, `${item.name} is one group`).toBe(1);
      expect([...groups][0], item.name).not.toBe("[]");
      for (const element of item.elements) {
        expect(element.type, item.name).not.toBe("image");
        expect(element.roughness, item.name).toBe(0);
        if (element.type === "text") expect(element.fontFamily, item.name).toBe(6);
      }
    }
  });

  it("keeps ids unique across items, so two items placed together never clash", () => {
    const ids = parsed.items.flatMap((item) => item.elements.map((element) => element.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
