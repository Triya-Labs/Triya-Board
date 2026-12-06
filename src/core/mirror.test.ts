import { describe, expect, it } from "vitest";
import type { MirrorEntry, MirrorManifest, MirrorTargets } from "./mirror";
import {
  describeMirrorProblem,
  dirsAbove,
  mirrorManifest,
  mirrorState,
  parseMirrorManifest,
  planMirrorRun,
  stampOf,
  unusedDirs,
} from "./mirror";

const entry = (path: string, key: string, extra: Partial<MirrorEntry> = {}): MirrorEntry => ({
  path,
  key,
  stamp: "s",
  hash: "h",
  size: 1,
  owners: {},
  ...extra,
});

const manifest = (files: MirrorEntry[], dirs: string[] = []): MirrorManifest =>
  mirrorManifest(files, dirs, [], 0);

const targets = (files: MirrorTargets["files"], dirs: string[] = []): MirrorTargets => ({
  files,
  dirs,
});

describe("mirror planning (STO-2)", () => {
  it("writes everything when there is no bookkeeping yet", () => {
    const plan = planMirrorRun(
      null,
      targets(
        [
          {
            path: "Triya Board/triya.json",
            key: "triya",
            stamp: "1",
            kind: "triya",
            ref: "",
            owners: {},
          },
        ],
        ["Triya Board"],
      ),
      new Set(),
    );
    expect(plan.writes.map((write) => write.file.key)).toEqual(["triya"]);
    expect(plan.mkdirs).toEqual(["Triya Board"]);
  });

  it("skips files whose key, stamp and place are unchanged, and rewrites the others", () => {
    const before = manifest([
      entry("Triya Board/A/a.excalidraw", "draft:a"),
      entry("Triya Board/B/b.excalidraw", "draft:b"),
      entry("Triya Board/C/c.excalidraw", "draft:c"),
    ]);
    const plan = planMirrorRun(
      before,
      targets([
        {
          path: "Triya Board/A/a.excalidraw",
          key: "draft:a",
          stamp: "s",
          kind: "draft",
          ref: "a",
          owners: {},
        },
        {
          path: "Triya Board/B/b.excalidraw",
          key: "draft:b",
          stamp: "t",
          kind: "draft",
          ref: "b",
          owners: {},
        },
        {
          path: "Triya Board/D/c.excalidraw",
          key: "draft:c",
          stamp: "s",
          kind: "draft",
          ref: "c",
          owners: {},
        },
      ]),
      new Set(),
    );
    expect(plan.writes.map((write) => [write.file.key, write.previous?.path])).toEqual([
      ["draft:b", "Triya Board/B/b.excalidraw"],
      ["draft:c", "Triya Board/C/c.excalidraw"],
    ]);
  });

  it("moves files of things in the Trash to _Trash, removes those gone for good, and numbers a taken place", () => {
    const owners = { projectId: "p", boardId: "b" };
    const before = manifest([
      entry("Triya Board/P/X/X.excalidraw", "draft:b", { owners, boardDir: "Triya Board/P/X" }),
      entry("Triya Board/P/X/revisions/Rev A/X Rev A.pdf", "pdf:r", {
        owners: { ...owners, revisionId: "r" },
        boardDir: "Triya Board/P/X",
        revisionDir: "Triya Board/P/X/revisions/Rev A",
      }),
      entry("Triya Board/_Trash/P/X/X.excalidraw", "draft:old", {
        owners: { projectId: "p", boardId: "old" },
        boardDir: "Triya Board/P/X",
      }),
      entry("Triya Board/P/Y/Y.excalidraw", "draft:gone", {
        owners: { projectId: "p", boardId: "gone" },
        boardDir: "Triya Board/P/Y",
      }),
    ]);
    const plan = planMirrorRun(before, targets([]), new Set(["b", "old"]));
    expect(plan.trashMoves.map((move) => move.to).sort()).toEqual([
      "Triya Board/_Trash/P/X (2)/X.excalidraw",
      "Triya Board/_Trash/P/X (2)/revisions/Rev A/X Rev A.pdf",
    ]);
    expect(plan.removals.map((removal) => removal.key)).toEqual(["draft:gone"]);
  });

  it("moves a withdrawn revision on its own while its board stays", () => {
    const before = manifest([
      entry("Triya Board/P/X/revisions/Rev B/X Rev B.pdf", "pdf:r", {
        owners: { projectId: "p", boardId: "b", revisionId: "r" },
        boardDir: "Triya Board/P/X",
        revisionDir: "Triya Board/P/X/revisions/Rev B",
      }),
    ]);
    const plan = planMirrorRun(before, targets([]), new Set(["r"]));
    expect(plan.trashMoves.map((move) => move.to)).toEqual([
      "Triya Board/_Trash/P/X/revisions/Rev B/X Rev B.pdf",
    ]);
  });

  it("takes away only folders nothing lives in, deepest first", () => {
    const dirs = ["Triya Board", "Triya Board/P", "Triya Board/P/X", "Triya Board/P/X/revisions"];
    expect(unusedDirs(dirs, targets([], ["Triya Board", "Triya Board/P"]), [])).toEqual([
      "Triya Board/P/X/revisions",
      "Triya Board/P/X",
    ]);
    expect(
      unusedDirs(dirs, targets([], ["Triya Board"]), [entry("Triya Board/P/X/a.pdf", "k")]),
    ).toEqual(["Triya Board/P/X/revisions"]);
  });

  it("lists the folders above a path", () => {
    expect(dirsAbove("Triya Board/P/X/a.pdf")).toEqual([
      "Triya Board",
      "Triya Board/P",
      "Triya Board/P/X",
    ]);
  });

  it("reads its bookkeeping back, and refuses damaged or foreign files and paths outside", () => {
    const written = mirrorManifest(
      [entry("Triya Board/a.json", "k"), entry("../outside.txt", "bad")],
      ["Triya Board", "/etc"],
      ["Triya Board/old.pdf"],
      Date.UTC(2026, 11, 6),
    );
    const read = parseMirrorManifest(JSON.stringify(written));
    expect(read?.files.map((file) => file.key)).toEqual(["k"]);
    expect(read?.dirs).toEqual(["Triya Board"]);
    expect(read?.stale).toEqual(["Triya Board/old.pdf"]);
    expect(parseMirrorManifest(null)).toBeNull();
    expect(parseMirrorManifest("{")).toBeNull();
    expect(parseMirrorManifest(JSON.stringify({ ...written, version: 2 }))).toBeNull();
    expect(parseMirrorManifest(JSON.stringify({ format: "other" }))).toBeNull();
  });

  it("gives stable short stamps", () => {
    expect(stampOf("abc")).toBe(stampOf("abc"));
    expect(stampOf("abc")).not.toBe(stampOf("abd"));
    expect(stampOf("abc")).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("mirror state", () => {
  const link = { id: "l1", handle: {}, folderName: "Documents", linkedAt: 1 };

  it("is off without a link, and ignores a status of an older link", () => {
    expect(mirrorState(null, null)).toEqual({ kind: "off" });
    expect(
      mirrorState(link, { linkId: "l0", lastWriteAt: 5, problem: { kind: "denied", at: 1 } }),
    ).toEqual({ kind: "current", folderName: "Documents", lastWriteAt: null });
  });

  it("is paused or has a problem as the running window recorded", () => {
    expect(
      mirrorState(link, { linkId: "l1", lastWriteAt: 5, problem: { kind: "paused", at: 1 } }),
    ).toEqual({ kind: "paused", folderName: "Documents", lastWriteAt: 5 });
    expect(
      mirrorState(link, { linkId: "l1", lastWriteAt: 5, problem: { kind: "gone", at: 1 } }),
    ).toEqual({ kind: "problem", problem: "gone", folderName: "Documents", lastWriteAt: 5 });
    expect(describeMirrorProblem("gone")).toContain("Link a folder again");
  });
});
