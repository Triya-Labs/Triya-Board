import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import type { MirrorManifest } from "@/core/mirror";
import { MIRROR_MANIFEST_PATH, parseMirrorManifest } from "@/core/mirror";
import { createDirectoryWriter } from "@/format/directoryWriter";
import { storageSource, writeExport } from "@/format/exportTree";
import { createMemoryWriter } from "@/format/writer";
import type { TestStorage } from "@/storage/testSupport";
import { fileWithId, image, label, openTestStorage, rectangle } from "@/storage/testSupport";
import type { Storage } from "@/storage/types";
import { runMirrorJob } from "./job";
import { mirrorSource } from "./runner";
import type { MemoryFolderOptions } from "./testSupport";
import { contents, MemoryFolder } from "./testSupport";

/**
 * The mirror job (STO-2) against a folder held in memory that behaves like a real one. The
 * folder's own tests on the browser's private file system are in tests/e2e/sto-2-mirror.spec.ts.
 */

const opened: TestStorage[] = [];
afterEach(() => {
  for (const entry of opened.splice(0)) entry.storage.close();
});

const NOW = Date.UTC(2026, 11, 6, 9, 0);
const decoder = new TextDecoder();

async function device(): Promise<TestStorage> {
  const test = await openTestStorage();
  opened.push(test);
  return test;
}

const pdf = (text: string) =>
  new TextEncoder().encode(`%PDF-1.7 ${text} %%EOF`).buffer as ArrayBuffer;

/** A project with folders, a board with pictures and two revisions, and a board in Unfiled. */
async function populate(storage: Storage) {
  const project = await storage.projects.create({ name: "Pump Station", numberPrefix: "SK-" });
  const sketches = await storage.folders.create({ projectId: project.id, name: "Sketches" });
  const piping = await storage.folders.create({
    projectId: project.id,
    parentId: sketches.id,
    name: "Piping",
  });
  await storage.folders.create({ projectId: project.id, name: "Empty" });
  const inlet = await storage.boards.create({
    projectId: project.id,
    folderId: piping.id,
    title: "Inlet manifold",
    number: "SK-001",
  });
  const drawing = [rectangle("r1"), label("t1", "Pump P-101"), image("i1", "file-a")];
  await storage.drafts.save({
    boardId: inlet.id,
    elements: drawing,
    appState: { viewBackgroundColor: "#ffffff" },
    files: [fileWithId("file-a", [1, 2, 3, 4, 5])],
  });
  for (const revision of ["A", "B"]) {
    await storage.revisions.issue({
      boardId: inlet.id,
      label: revision,
      date: "2026-12-01",
      description: `Issued ${revision}`,
      elements: drawing,
      appState: { viewBackgroundColor: "#ffffff" },
      files: [],
      pdf: pdf(revision),
      pdfEngine: "vector-1",
      pdfFileName: `SK-001 Rev ${revision} Inlet manifold.pdf`,
    });
  }
  const sketch = await storage.boards.create({ title: "Quick sketch" });
  await storage.drafts.save({
    boardId: sketch.id,
    elements: [rectangle("q1")],
    appState: {},
    files: [],
  });
  return { project, sketches, piping, inlet, sketch };
}

/** A linked folder that already holds something of the user's. */
function linkedFolder(options: MemoryFolderOptions = {}) {
  const log: string[] = [];
  const root = new MemoryFolder("Documents", { ...options, log });
  return { root, log };
}

async function seedUserFiles(root: MemoryFolder) {
  const notes = await root.getFileHandle("notes.txt", { create: true });
  const writable = await notes.createWritable();
  await writable.write(new TextEncoder().encode("mine"));
  await writable.close();
}

async function mirror(storage: Storage, root: MemoryFolder, now = NOW) {
  const writer = createDirectoryWriter(root);
  const bytes = await writer.readFile(MIRROR_MANIFEST_PATH);
  const manifest = parseMirrorManifest(bytes ? decoder.decode(bytes) : null);
  return runMirrorJob(mirrorSource(storage), writer, manifest, {
    appVersion: "test",
    now: () => now,
  });
}

/** The zip of everything, as Phase 8 writes it, file by file. */
async function zipOfEverything(storage: Storage, now = NOW) {
  const { writer, files, dirs } = createMemoryWriter();
  await writeExport(storageSource(storage), { kind: "all" }, writer, {
    appVersion: "test",
    now: () => now,
  });
  return { files, dirs: [...dirs].sort() };
}

/** What the mirror holds of the export: its files and folders, without its bookkeeping. */
function mirrored(root: MemoryFolder) {
  const { files, dirs } = contents(root);
  const inside = [...files.entries()].filter(
    ([path]) => path.startsWith("Triya Board/") && path !== MIRROR_MANIFEST_PATH,
  );
  return {
    files: new Map(inside.map(([path, file]) => [path, file.bytes])),
    dirs: dirs.filter((dir) => dir === "Triya Board" || dir.startsWith("Triya Board/")),
  };
}

function expectSameAsZip(
  mirror: ReturnType<typeof mirrored>,
  zip: Awaited<ReturnType<typeof zipOfEverything>>,
) {
  expect([...mirror.files.keys()].sort()).toEqual([...zip.files.keys()].sort());
  for (const [path, bytes] of zip.files) {
    expect(decoder.decode(mirror.files.get(path)), path).toBe(decoder.decode(bytes));
  }
  expect(mirror.dirs).toEqual(zip.dirs);
}

function manifestOf(root: MemoryFolder): MirrorManifest {
  const file = contents(root).files.get(MIRROR_MANIFEST_PATH);
  const manifest = parseMirrorManifest(file ? decoder.decode(file.bytes) : null);
  if (!manifest) throw new Error("No mirror bookkeeping");
  return manifest;
}

const writes = (log: readonly string[]) =>
  log.filter((line) => line.startsWith("write:")).map((line) => line.slice(6));

describe("the folder mirror", () => {
  it("writes, the first time, the very files and folders of a zip of everything", async () => {
    const { storage } = await device();
    await populate(storage);
    const { root } = linkedFolder();
    await seedUserFiles(root);

    const outcome = await mirror(storage, root);
    expect(outcome.stopped).toBe(false);
    expectSameAsZip(mirrored(root), await zipOfEverything(storage));
    // Its bookkeeping knows every file and its hash.
    const manifest = manifestOf(root);
    expect(manifest.files.map((entry) => entry.path).sort()).toEqual(
      [...mirrored(root).files.keys()].sort(),
    );
    // Nothing outside "Triya Board" was touched.
    expect(decoder.decode(contents(root).files.get("notes.txt")?.bytes)).toBe("mine");
    expect([...root.entries.keys()].sort()).toEqual(["Triya Board", "notes.txt"]);
  });

  it("writes nothing when nothing changed", async () => {
    const { storage } = await device();
    await populate(storage);
    const { root, log } = linkedFolder();
    await mirror(storage, root);
    log.length = 0;
    const outcome = await mirror(storage, root);
    expect(outcome.written).toBe(0);
    expect(log).toEqual([]);
  });

  it("after a change to the personal library, writes only library.excalidrawlib and the bookkeeping (STO-4)", async () => {
    const { storage } = await device();
    await populate(storage);
    const { root, log } = linkedFolder();
    await mirror(storage, root);
    log.length = 0;

    const { added } = await storage.library.add([{ name: "Pump", elements: [rectangle("p")] }]);
    await mirror(storage, root);
    expect(writes(log).sort()).toEqual(
      ["Triya Board/.triya-mirror.json", "Triya Board/library.excalidrawlib"].sort(),
    );
    const library = JSON.parse(
      decoder.decode(contents(root).files.get("Triya Board/library.excalidrawlib")?.bytes),
    );
    expect(library.libraryItems.map((item: { name: string }) => item.name)).toEqual(["Pump"]);
    expectSameAsZip(mirrored(root), await zipOfEverything(storage));

    // A rename and a deletion are changes too.
    log.length = 0;
    await storage.library.rename(added[0]?.id ?? "", "Valve");
    await mirror(storage, root);
    expect(writes(log)).toContain("Triya Board/library.excalidrawlib");
    log.length = 0;
    await storage.trash.trashLibraryItem(added[0]?.id ?? "");
    await mirror(storage, root);
    expect(writes(log)).toContain("Triya Board/library.excalidrawlib");
  });

  it("after an edit, writes only that board's draft, its project's project.json and the bookkeeping", async () => {
    const { storage } = await device();
    const { inlet } = await populate(storage);
    const { root, log } = linkedFolder();
    await mirror(storage, root);
    log.length = 0;

    await storage.drafts.save({
      boardId: inlet.id,
      elements: [rectangle("r1"), rectangle("r2")],
      appState: { viewBackgroundColor: "#ffffff" },
      files: [],
    });
    await mirror(storage, root);
    expect(writes(log).sort()).toEqual(
      [
        "Triya Board/.triya-mirror.json",
        // The board's "updatedAt" is in its project's project.json (DATA-FORMAT.md).
        "Triya Board/Pump Station/project.json",
        "Triya Board/Pump Station/Sketches/Piping/SK-001 Inlet manifold/SK-001 Inlet manifold.excalidraw",
      ].sort(),
    );
    expectSameAsZip(mirrored(root), await zipOfEverything(storage));
  });

  it("writes a new revision's two files once, and never again after later edits", async () => {
    const { storage } = await device();
    const { inlet } = await populate(storage);
    const { root, log } = linkedFolder();
    await mirror(storage, root);
    log.length = 0;

    await storage.revisions.issue({
      boardId: inlet.id,
      label: "C",
      date: "2026-12-06",
      description: "Issued C",
      elements: [rectangle("r1")],
      appState: {},
      files: [],
      pdf: pdf("C"),
      pdfEngine: "vector-1",
      pdfFileName: "SK-001 Rev C Inlet manifold.pdf",
    });
    await mirror(storage, root);
    const revisionFiles = writes(log).filter((path) => path.includes("/revisions/"));
    expect(revisionFiles.sort()).toEqual([
      "Triya Board/Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev C/SK-001 Rev C Inlet manifold.excalidraw",
      "Triya Board/Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev C/SK-001 Rev C Inlet manifold.pdf",
    ]);

    log.length = 0;
    await storage.drafts.save({
      boardId: inlet.id,
      elements: [rectangle("r9")],
      appState: {},
      files: [],
    });
    await storage.revisions.updateDescription(
      (await storage.revisions.listByBoard(inlet.id))[0]?.id ?? "",
      "Corrected",
    );
    await mirror(storage, root);
    expect(writes(log).filter((path) => path.includes("/revisions/"))).toEqual([]);
    expectSameAsZip(mirrored(root), await zipOfEverything(storage));
  });

  it("follows a renamed and a moved board, and leaves no copy behind", async () => {
    const { storage } = await device();
    const { inlet, sketch, project, sketches } = await populate(storage);
    const { root } = linkedFolder();
    await mirror(storage, root);

    await storage.boards.rename(inlet.id, "Outlet manifold");
    await storage.boards.move(sketch.id, { projectId: project.id, folderId: sketches.id });
    await mirror(storage, root);
    expectSameAsZip(mirrored(root), await zipOfEverything(storage));
    const paths = [...mirrored(root).files.keys()];
    expect(paths.some((path) => path.includes("Inlet manifold"))).toBe(false);
    expect(paths.some((path) => path.startsWith("Triya Board/Unfiled/Quick sketch"))).toBe(false);
    expect(manifestOf(root).stale).toEqual([]);
  });

  it("follows a change of case only, on a folder that ignores case", async () => {
    const { storage } = await device();
    const { sketch } = await populate(storage);
    const { root } = linkedFolder({ caseInsensitive: true });
    await mirror(storage, root);

    await storage.boards.rename(sketch.id, "QUICK SKETCH");
    await mirror(storage, root);
    const drafts = [...mirrored(root).files.keys()].filter((path) =>
      path.toLowerCase().includes("quick sketch"),
    );
    // One file; the folder keeps the name it had, as Windows and macOS do.
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.endsWith("/QUICK SKETCH.excalidraw")).toBe(true);
  });

  it("moves a deleted board into _Trash, brings it back on restore, and removes it when the Trash is emptied", async () => {
    const { storage } = await device();
    const { inlet } = await populate(storage);
    const { root } = linkedFolder();
    await mirror(storage, root);
    const boardDir = "Triya Board/Pump Station/Sketches/Piping/SK-001 Inlet manifold";
    const trashDir = "Triya Board/_Trash/Pump Station/Sketches/Piping/SK-001 Inlet manifold";
    const before = [...mirrored(root).files.keys()].filter((path) => path.startsWith(boardDir));
    expect(before).toHaveLength(5);

    const entry = await storage.trash.trashBoard(inlet.id);
    await mirror(storage, root);
    let paths = [...mirrored(root).files.keys()];
    expect(paths.filter((path) => path.startsWith(`${boardDir}/`))).toEqual([]);
    expect(paths.filter((path) => path.startsWith(`${trashDir}/`)).sort()).toEqual(
      before.map((path) => path.replace(boardDir, trashDir)).sort(),
    );
    // The board's empty folders went with it; the folder it sat in stays, as in the app.
    expect(mirrored(root).dirs).not.toContain(boardDir);
    expect(mirrored(root).dirs).toContain("Triya Board/Pump Station/Sketches/Piping");

    await storage.trash.restore(entry.id);
    await mirror(storage, root);
    paths = [...mirrored(root).files.keys()];
    expect(paths.filter((path) => path.startsWith("Triya Board/_Trash/"))).toEqual([]);
    expectSameAsZip(
      { ...mirrored(root), dirs: mirrored(root).dirs },
      await zipOfEverything(storage),
    );

    await storage.trash.trashBoard(inlet.id);
    await mirror(storage, root);
    await storage.trash.empty();
    await mirror(storage, root);
    paths = [...mirrored(root).files.keys()];
    expect(paths.filter((path) => path.includes("Inlet manifold"))).toEqual([]);
    expect(mirrored(root).dirs.filter((dir) => dir.startsWith("Triya Board/_Trash"))).toEqual([]);
    expectSameAsZip(mirrored(root), await zipOfEverything(storage));
  });

  it("keeps a second deleted board of the same name apart in _Trash", async () => {
    const { storage } = await device();
    await populate(storage);
    const { root } = linkedFolder();
    const first = await storage.boards.create({ title: "Sketch" });
    await mirror(storage, root);
    await storage.trash.trashBoard(first.id);
    await mirror(storage, root);
    const second = await storage.boards.create({ title: "Sketch" });
    await mirror(storage, root);
    await storage.trash.trashBoard(second.id);
    await mirror(storage, root);
    const inTrash = [...mirrored(root).files.keys()].filter((path) =>
      path.startsWith("Triya Board/_Trash/"),
    );
    expect(inTrash.sort()).toEqual([
      "Triya Board/_Trash/Unfiled/Sketch (2)/Sketch.excalidraw",
      "Triya Board/_Trash/Unfiled/Sketch/Sketch.excalidraw",
    ]);
  });

  it("moves a withdrawn revision into _Trash on its own", async () => {
    const { storage } = await device();
    const { inlet } = await populate(storage);
    const { root } = linkedFolder();
    await mirror(storage, root);
    const latest = (await storage.revisions.listByBoard(inlet.id)).find(
      (revision) => revision.label === "B",
    );
    await storage.revisions.withdraw(latest?.id ?? "");
    await mirror(storage, root);
    const inTrash = [...mirrored(root).files.keys()].filter((path) =>
      path.startsWith("Triya Board/_Trash/"),
    );
    expect(inTrash.sort()).toEqual([
      "Triya Board/_Trash/Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev B/SK-001 Rev B Inlet manifold.excalidraw",
      "Triya Board/_Trash/Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev B/SK-001 Rev B Inlet manifold.pdf",
    ]);
    expectSameAsZip(
      {
        files: new Map(
          [...mirrored(root).files].filter(([path]) => !path.startsWith("Triya Board/_Trash/")),
        ),
        dirs: mirrored(root).dirs.filter((dir) => !dir.startsWith("Triya Board/_Trash")),
      },
      await zipOfEverything(storage),
    );
  });

  it("leaves its bookkeeping true to the folder when a write fails, and the next run repairs the mirror", async () => {
    const { storage } = await device();
    const { inlet } = await populate(storage);
    let failing = false;
    const options: MemoryFolderOptions = {
      failWrite: (path) => failing && /Rev B .* manifold\.excalidraw$/.test(path),
    };
    const { root } = linkedFolder(options);

    // A first run that fails half-way.
    failing = true;
    await expect(mirror(storage, root)).rejects.toThrow("failed");
    const afterFailure = manifestOf(root);
    const held = contents(root).files;
    for (const entry of afterFailure.files) {
      // Everything the bookkeeping names is there, with the content it says.
      expect(held.has(entry.path), entry.path).toBe(true);
    }
    expect(
      afterFailure.files.some((entry) => entry.path.endsWith("Rev B Inlet manifold.excalidraw")),
    ).toBe(false);

    // Then a change, and a run that fails again after the change was written.
    await storage.boards.rename(inlet.id, "Outlet manifold");
    await expect(mirror(storage, root)).rejects.toThrow("failed");
    for (const entry of manifestOf(root).files) {
      expect(contents(root).files.has(entry.path), entry.path).toBe(true);
    }

    // The next run that can write repairs everything.
    failing = false;
    await mirror(storage, root);
    expectSameAsZip(mirrored(root), await zipOfEverything(storage));
    expect(manifestOf(root).stale).toEqual([]);
  });

  it("stops between files when asked to, with its bookkeeping saved", async () => {
    const { storage } = await device();
    await populate(storage);
    const { root } = linkedFolder();
    let asked = 0;
    const outcome = await runMirrorJob(mirrorSource(storage), createDirectoryWriter(root), null, {
      appVersion: "test",
      now: () => NOW,
      shouldStop: () => ++asked > 2,
    });
    expect(outcome.stopped).toBe(true);
    expect(manifestOf(root).files).toHaveLength(2);
    await mirror(storage, root);
    expectSameAsZip(mirrored(root), await zipOfEverything(storage));
  });

  it("starts again from nothing when its bookkeeping is gone", async () => {
    const { storage } = await device();
    await populate(storage);
    const { root } = linkedFolder();
    await mirror(storage, root);
    await (await root.getDirectoryHandle("Triya Board")).removeEntry(".triya-mirror.json");
    await mirror(storage, root);
    expectSameAsZip(mirrored(root), await zipOfEverything(storage));
    expect(manifestOf(root).files.length).toBeGreaterThan(0);
  });
});
