import { describe, expect, it } from "vitest";
import { TRASH_RETENTION_DAYS, TRASH_RETENTION_MS } from "./limits";
import { UNFILED_PROJECT_ID } from "./model";
import {
  daysLeft,
  expiredEntries,
  isExpired,
  isUnderstoodKind,
  kindName,
  restoreTarget,
  trashExpiry,
  unreferencedBlobs,
} from "./trash";

const DAY = 24 * 60 * 60 * 1_000;

describe("expiry (TRASH-1, TRASH-2)", () => {
  it("keeps a deleted item for 30 days", () => {
    expect(TRASH_RETENTION_DAYS).toBe(30);
    expect(TRASH_RETENTION_MS).toBe(30 * DAY);
    expect(trashExpiry(1_000)).toBe(1_000 + 30 * DAY);
  });

  it("removes only items older than 30 days", () => {
    const now = 100 * DAY;
    const entry = (id: string, ageDays: number, ageMs = 0) => ({
      id,
      expiresAt: trashExpiry(now - ageDays * DAY - ageMs),
    });
    const entries = [
      entry("today", 0),
      entry("a week", 7),
      entry("a second short of 30 days", 30, -1_000),
      entry("exactly 30 days", 30),
      entry("31 days", 31),
      entry("a year", 365),
    ];
    expect(expiredEntries(entries, now).map((item) => item.id)).toEqual([
      "exactly 30 days",
      "31 days",
      "a year",
    ]);
    expect(isExpired(entry("29 days", 29), now)).toBe(false);
    expect(expiredEntries([], now)).toEqual([]);
  });

  it("counts the days an item has left, rounding up", () => {
    const now = 50 * DAY;
    expect(daysLeft({ expiresAt: trashExpiry(now) }, now)).toBe(30);
    expect(daysLeft({ expiresAt: now + DAY + 1 }, now)).toBe(2);
    expect(daysLeft({ expiresAt: now + 1 }, now)).toBe(1);
    expect(daysLeft({ expiresAt: now }, now)).toBe(0);
    expect(daysLeft({ expiresAt: now - 5 * DAY }, now)).toBe(0);
  });
});

describe("kinds of Trash entry", () => {
  it("understands boards, folders, projects, replaced drafts, withdrawn revisions and library items, and names the rest without handling them", () => {
    expect(
      ["project", "folder", "board", "draft", "revision", "libraryItem"].every(isUnderstoodKind),
    ).toBe(true);
    expect(["something-new", ""].some(isUnderstoodKind)).toBe(false);
    expect(kindName("libraryItem")).toBe("Library item");
    expect(kindName("board")).toBe("Board");
    expect(kindName("revision")).toBe("Withdrawn revision");
    expect(kindName("draft")).toBe("Replaced draft");
    expect(kindName("something-new")).toBe("something-new");
    expect(kindName("")).toBe("Item");
  });
});

describe("where a restored item goes (TRASH-1)", () => {
  const live = {
    projects: new Set([UNFILED_PROJECT_ID, "pump"]),
    folders: new Map([
      ["sketches", "pump"],
      ["moved", "other-project"],
    ]),
  };

  it("back into its folder", () => {
    expect(restoreTarget({ projectId: "pump", parentId: "sketches", path: "" }, live)).toEqual({
      projectId: "pump",
      parentId: "sketches",
      movedToUnfiled: false,
    });
  });

  it("back to the root of its project", () => {
    expect(restoreTarget({ projectId: "pump", parentId: null, path: "" }, live)).toEqual({
      projectId: "pump",
      parentId: null,
      movedToUnfiled: false,
    });
  });

  it("follows a folder that has moved to another project since", () => {
    expect(restoreTarget({ projectId: "pump", parentId: "moved", path: "" }, live)).toEqual({
      projectId: "other-project",
      parentId: "moved",
      movedToUnfiled: false,
    });
  });

  it("to Unfiled when its folder no longer exists", () => {
    expect(restoreTarget({ projectId: "pump", parentId: "gone", path: "" }, live)).toEqual({
      projectId: UNFILED_PROJECT_ID,
      parentId: null,
      movedToUnfiled: true,
    });
  });

  it("to Unfiled when its project no longer exists", () => {
    expect(restoreTarget({ projectId: "gone", parentId: null, path: "" }, live)).toEqual({
      projectId: UNFILED_PROJECT_ID,
      parentId: null,
      movedToUnfiled: true,
    });
  });
});

describe("blob garbage collection (ARCHITECTURE §5.2)", () => {
  const keys = [
    "draft-image",
    "trashed-draft-image",
    "revision-image",
    "revision-pdf",
    "library-image",
    "kept-by-trash",
    "orphan-1",
    "orphan-2",
  ];

  it("never removes a blob still referenced by a draft, revision, trashed item or library item", () => {
    const removable = unreferencedBlobs(keys, {
      // Drafts of live boards and of boards in the Trash are both in the drafts table.
      draftFileIds: [["draft-image"], [], ["trashed-draft-image", "draft-image"]],
      records: [
        // A revision: its frozen scene's images and its stored PDF.
        { id: "r1", boardId: "b", fileIds: ["revision-image"], pdfBlob: "revision-pdf" },
        // A library item, in a shape this code has never seen.
        { id: "l1", elements: [{ type: "image", fileId: "library-image" }] },
        // A Trash entry that carries a replaced draft.
        { id: "t1", kind: "draft", payload: { files: new Set(["kept-by-trash"]) } },
      ],
    });
    expect(removable).toEqual(["orphan-1", "orphan-2"]);
  });

  it("removes nothing when everything is referenced, and everything when nothing is", () => {
    expect(unreferencedBlobs(["a", "b"], { draftFileIds: [["a", "b"]], records: [] })).toEqual([]);
    expect(unreferencedBlobs(["a", "b"], { draftFileIds: [], records: [] })).toEqual(["a", "b"]);
    expect(unreferencedBlobs([], { draftFileIds: [["a"]], records: [{ x: "b" }] })).toEqual([]);
  });

  it("finds a key wherever it is in a record: nested, in a map, or as an object key", () => {
    const records = [
      { deep: { deeper: [{ deepest: "nested" }] } },
      { files: new Map([["map-key", { mime: "image/png" }]]) },
      { byHash: { "object-key": 1 } },
      { bytes: new Uint8Array([1, 2, 3]), buffer: new ArrayBuffer(4), nothing: null, n: 7 },
    ];
    expect(
      unreferencedBlobs(["nested", "map-key", "object-key", "unused"], {
        draftFileIds: [],
        records,
      }),
    ).toEqual(["unused"]);
  });

  it("ends on a record that refers to itself", () => {
    const loop: Record<string, unknown> = { id: "x" };
    loop.self = loop;
    expect(unreferencedBlobs(["x", "y"], { draftFileIds: [], records: [loop] })).toEqual(["y"]);
  });
});
