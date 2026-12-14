import { describe, expect, it } from "vitest";
import {
  canonicalDraftContent,
  extractSearchText,
  legacyDraftContent,
  referencedFileIds,
} from "./draftContent";
import type { StoredElement } from "./model";

const rectangle: StoredElement = {
  id: "r1",
  type: "rectangle",
  x: 10,
  y: 20,
  width: 100,
  height: 50,
  seed: 1234,
  version: 3,
  versionNonce: 111,
  updated: 1_700_000_000_000,
  index: "a0",
  isDeleted: false,
};
const text: StoredElement = {
  id: "t1",
  type: "text",
  text: "Pump P-101\nsuction",
  originalText: "Pump P-101 suction",
  version: 1,
  versionNonce: 5,
  updated: 1,
  index: "a1",
  isDeleted: false,
};

describe("canonicalDraftContent", () => {
  it("reads an empty list of bound elements as null, as Excalidraw writes either (D-046)", () => {
    const unbound = { ...rectangle, boundElements: null };
    const emptied = { ...rectangle, boundElements: [] };
    expect(canonicalDraftContent([emptied, text])).toBe(canonicalDraftContent([unbound, text]));
    const bound = { ...rectangle, boundElements: [{ type: "text", id: "t1" }] };
    expect(canonicalDraftContent([bound])).not.toBe(canonicalDraftContent([unbound]));
  });

  it("ignores edit counters, timestamps and ordering keys", () => {
    const touched: StoredElement = {
      ...rectangle,
      version: 9,
      versionNonce: 987_654,
      updated: 1_800_000_000_000,
      index: "b7",
    };
    expect(canonicalDraftContent([touched, text])).toBe(canonicalDraftContent([rectangle, text]));
  });

  it("does not depend on the order of an element's keys", () => {
    const reversed = Object.fromEntries(Object.entries(rectangle).reverse()) as StoredElement;
    expect(canonicalDraftContent([reversed])).toBe(canonicalDraftContent([rectangle]));
  });

  it("changes when the drawing changes", () => {
    const moved: StoredElement = { ...rectangle, x: 11 };
    expect(canonicalDraftContent([moved])).not.toBe(canonicalDraftContent([rectangle]));
  });

  it("changes when the stacking order changes", () => {
    expect(canonicalDraftContent([text, rectangle])).not.toBe(
      canonicalDraftContent([rectangle, text]),
    );
  });

  it("leaves out deleted elements and elements the app generated", () => {
    const deleted: StoredElement = { ...rectangle, id: "r2", isDeleted: true };
    const strip: StoredElement = {
      ...rectangle,
      id: "strip",
      customData: { triya: { v: 1, kind: "titleStrip", sheetId: "s", part: "frame" } },
    };
    const stamp: StoredElement = {
      ...rectangle,
      id: "stamp",
      customData: { triya: { v: 1, kind: "stamp", sheetId: "s", part: "frame" } },
    };
    expect(canonicalDraftContent([rectangle, deleted, strip, stamp])).toBe(
      canonicalDraftContent([rectangle]),
    );
  });

  it("keeps user elements that carry other custom data", () => {
    const sheet: StoredElement = {
      ...rectangle,
      id: "s",
      customData: { triya: { kind: "sheet" } },
    };
    expect(canonicalDraftContent([rectangle, sheet])).not.toBe(canonicalDraftContent([rectangle]));
  });
});

describe("extractSearchText", () => {
  it("collects the text on the canvas in lower case, as the user typed it", () => {
    expect(extractSearchText([rectangle, text])).toBe("pump p-101 suction");
  });

  it("skips deleted text", () => {
    expect(extractSearchText([{ ...text, isDeleted: true }])).toBe("");
  });

  it("skips the text of a title strip, which the app wrote", () => {
    const field: StoredElement = {
      ...text,
      id: "f",
      customData: { triya: { v: 1, kind: "titleStrip", sheetId: "s", part: "field:title" } },
    };
    expect(extractSearchText([text, field])).toBe("pump p-101 suction");
  });
});

describe("referencedFileIds", () => {
  it("lists each image file once and ignores deleted images", () => {
    const image = (id: string, fileId: string, isDeleted = false): StoredElement => ({
      id,
      type: "image",
      fileId,
      isDeleted,
    });
    expect(
      referencedFileIds([
        image("a", "f1"),
        image("b", "f2"),
        image("c", "f1"),
        image("d", "f3", true),
      ]),
    ).toEqual(["f1", "f2"]);
  });
});

describe("legacyDraftContent", () => {
  it("is the text before D-046, given only where it differs from today's", () => {
    expect(legacyDraftContent([rectangle, text])).toBeUndefined();
    expect(legacyDraftContent([{ ...rectangle, boundElements: null }])).toBeUndefined();
    const emptied = { ...rectangle, boundElements: [] };
    const legacy = legacyDraftContent([emptied, text]);
    expect(legacy).toBeDefined();
    expect(legacy).not.toBe(canonicalDraftContent([emptied, text]));
    expect(legacy).toContain('"boundElements":[]');
  });
});
