import { describe, expect, it } from "vitest";
import type { SceneElement } from "@/core/sheets";
import type { SceneTools } from "./applyElements";
import { mergeScene } from "./applyElements";
import type { ExcalidrawElement } from "./types";

/** Stand-ins for Excalidraw's own functions: a new version on change, defaults on completion. */
const tools: SceneTools = {
  withChanges: (element, changes) =>
    ({ ...element, ...changes, version: element.version + 1 }) as ExcalidrawElement,
  complete: (elements) =>
    elements.map((element) => ({
      ...element,
      version: 1,
      isDeleted: false,
      completed: true,
    })) as never,
};

const element = (id: string, more: Record<string, unknown> = {}) =>
  ({
    id,
    type: "rectangle",
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    version: 1,
    isDeleted: false,
    ...more,
  }) as unknown as ExcalidrawElement;

const wanted = (elements: readonly unknown[]) => elements as readonly SceneElement[];

describe("mergeScene", () => {
  it("returns nothing when the wanted scene is what the canvas holds", () => {
    const a = element("a");
    const b = element("b");
    expect(mergeScene([a, b], wanted([a, b]), tools)).toBeUndefined();
  });

  it("returns nothing when a wanted element is another object with the same fields", () => {
    const a = element("a");
    expect(mergeScene([a], wanted([{ ...a }]), tools)).toBeUndefined();
  });

  it("gives a changed element a new version with only the changed fields", () => {
    const a = element("a", { name: "old", index: "a0", versionNonce: 5 });
    const b = element("b");
    const merged = mergeScene([a, b], wanted([{ ...a, name: "new", width: 20 }, b]), tools);
    expect(merged?.[0]).toMatchObject({ id: "a", name: "new", width: 20, version: 2, index: "a0" });
    expect(merged?.[1]).toBe(b);
  });

  it("never lets a wanted element overwrite Excalidraw's bookkeeping", () => {
    const a = element("a", { version: 7, versionNonce: 5, updated: 100, index: "a3" });
    const stale = { ...a, version: 1, versionNonce: 1, updated: 1, index: "zz", x: 50 };
    const merged = mergeScene([a], wanted([stale]), tools);
    expect(merged?.[0]).toMatchObject({
      x: 50,
      version: 8,
      versionNonce: 5,
      updated: 100,
      index: "a3",
    });
  });

  it("marks an element deleted when the wanted scene no longer has it", () => {
    const a = element("a");
    const b = element("b");
    const merged = mergeScene([a, b], wanted([b]), tools);
    expect(merged?.[0]).toMatchObject({ id: "a", isDeleted: true, version: 2 });
    expect(merged?.[1]).toBe(b);
  });

  it("hands deleted elements back untouched: Excalidraw keeps them for undo", () => {
    const gone = element("gone", { isDeleted: true });
    const a = element("a");
    const merged = mergeScene([gone, a], wanted([{ ...a, x: 5 }]), tools);
    expect(merged?.[0]).toBe(gone);
    expect(mergeScene([gone, a], wanted([a]), tools)).toBeUndefined();
  });

  it("brings back a deleted element that is wanted again", () => {
    const gone = element("gone", { isDeleted: true });
    const merged = mergeScene([gone], wanted([{ ...gone, isDeleted: false, x: 9 }]), tools);
    expect(merged?.[0]).toMatchObject({ id: "gone", isDeleted: false, x: 9, version: 2 });
  });

  it("completes new elements and puts them on top, keeping the order of the others", () => {
    const a = element("a");
    const b = element("b");
    const sheet = { id: "s", type: "frame", x: 0, y: 0, width: 100, height: 50 };
    const merged = mergeScene([a, b], wanted([sheet, a, b]), tools);
    expect(merged?.map((entry) => entry.id)).toEqual(["a", "b", "s"]);
    expect(merged?.[2]).toMatchObject({ type: "frame", completed: true, version: 1 });
  });
});
