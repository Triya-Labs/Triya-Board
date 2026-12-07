import "fake-indexeddb/auto";
import { zipSync } from "fflate";
import { afterEach, describe, expect, it } from "vitest";
import { formatJson, ImportError } from "@/core/dataFormat";
import type { BoardRecord, StoredElement } from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import type { OpenedStorage } from "@/storage/storageRuntime";
import { openStorageRuntime } from "@/storage/storageRuntime";
import type { TestStorage } from "@/storage/testSupport";
import {
  failWritesTo,
  fileWithId,
  image,
  label,
  openTestStorage,
  rectangle,
  snapshot,
} from "@/storage/testSupport";
import type { Storage } from "@/storage/types";
import { readExportZip, readZip, storageSource, writeExport } from "./index";
import { createZipWriter } from "./writer";

const opened: OpenedStorage[] = [];
afterEach(() => {
  for (const entry of opened.splice(0)) entry.storage.close();
});

async function source(): Promise<TestStorage> {
  const test = await openTestStorage();
  opened.push(test);
  return test;
}

let empties = 0;
/** An empty database whose ids cannot be mistaken for the source's. */
async function emptyTarget(): Promise<OpenedStorage> {
  let id = 0;
  const run = empties++;
  const target = await openStorageRuntime({
    namePrefix: `import-${run}-`,
    newId: () => `copy-${run}-${id++}`,
  });
  opened.push(target);
  return target;
}

/** Exports a scope into a zip held in memory. */
async function exportZip(storage: Storage, scope: Parameters<typeof writeExport>[1]) {
  const chunks: Uint8Array[] = [];
  const writer = createZipWriter({
    write: async (chunk) => void chunks.push(chunk),
    close: async () => undefined,
  });
  const outcome = await writeExport(storageSource(storage), scope, writer, { appVersion: "test" });
  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return { bytes, outcome };
}

const pdf = (text: string) =>
  new TextEncoder().encode(`%PDF-1.7 ${text} %%EOF`).buffer as ArrayBuffer;

/** A device with a project, folders, boards with pictures, revisions, and things in the Trash. */
async function populate(storage: Storage) {
  const project = await storage.projects.create({
    name: "Pump Station",
    numberPrefix: "SK-",
    revisionScheme: "custom",
    customRevisionLabels: ["P1", "P2", "C1"],
    defaultStripVariant: "minimal-with-revisions",
  });
  const sketches = await storage.folders.create({ projectId: project.id, name: "Sketches" });
  const piping = await storage.folders.create({
    projectId: project.id,
    parentId: sketches.id,
    name: "Piping",
  });
  const inlet = await storage.boards.create({
    projectId: project.id,
    folderId: piping.id,
    title: "Inlet manifold",
    number: "SK-001",
  });
  await storage.boards.update(inlet.id, { stripVariant: "minimal" });
  const drawing: StoredElement[] = [
    rectangle("r1"),
    label("t1", "Pump P-101"),
    image("i1", "file-a"),
  ];
  await storage.drafts.save({
    boardId: inlet.id,
    elements: drawing,
    appState: { viewBackgroundColor: "#ffffff", scrollX: 40, zoom: { value: 1.5 } },
    files: [fileWithId("file-a", [1, 2, 3, 4, 5])],
  });
  const issue = (
    board: BoardRecord,
    revisionLabel: string,
    elements: StoredElement[],
    files = [],
  ) =>
    storage.revisions.issue({
      boardId: board.id,
      label: revisionLabel,
      date: revisionLabel === "P1" ? "2026-11-22" : "2026-12-01",
      description: `Issued ${revisionLabel}`,
      elements,
      appState: { viewBackgroundColor: "#ffffff", scrollX: 12 },
      files,
      pdf: pdf(revisionLabel),
      pdfEngine: revisionLabel === "P1" ? "raster-1" : "vector-1",
      pdfFileName: `SK-001 Rev ${revisionLabel} Inlet manifold.pdf`,
    });
  await issue(inlet, "P1", drawing);
  const second = [...drawing, image("i2", "file-b"), label("t2", "Valve V-2")];
  await issue(inlet, "P2", second, [fileWithId("file-b", [9, 8, 7])] as never);
  // A draft that has moved on since the last revision.
  await storage.drafts.save({
    boardId: inlet.id,
    elements: [...second, rectangle("r9")],
    appState: { viewBackgroundColor: "#ffffff" },
    files: [],
  });
  // A third revision, withdrawn: it is in the Trash and not exported.
  const withdrawn = await issue(inlet, "C1", second);
  await storage.revisions.withdraw(withdrawn.revision.id);

  const layout = await storage.boards.create({
    projectId: project.id,
    folderId: sketches.id,
    title: "Layout",
    number: "SK-002",
  });
  await storage.drafts.save({
    boardId: layout.id,
    elements: [rectangle("r2")],
    appState: {},
    files: [],
  });
  const unfiled = await storage.boards.create({ title: "Quick idea" });
  await storage.drafts.save({
    boardId: unfiled.id,
    elements: [label("t3", "Idea")],
    appState: {},
    files: [],
  });
  const gone = await storage.boards.create({ projectId: project.id, title: "Deleted board" });
  await storage.trash.trashBoard(gone.id);
  const goneFolder = await storage.folders.create({ projectId: project.id, name: "Old" });
  await storage.trash.trashFolder(goneFolder.id);
  return { project, sketches, piping, inlet, layout, unfiled };
}

/** The tree as names, with everything that should survive a round trip, and no ids. */
async function describeTree(storage: Storage) {
  const projects = await storage.projects.list();
  const folders = await storage.folders.listAll();
  const boards = await storage.boards.listAll();
  const folderPath = (id: string | null): string => {
    const folder = folders.find((entry) => entry.id === id);
    return folder ? `${folderPath(folder.parentId)}/${folder.name}` : "";
  };
  const out = [];
  for (const project of projects) {
    const { id: _id, createdAt: _c, updatedAt: _u, ...settings } = project;
    const inProject = boards.filter((board) => board.projectId === project.id);
    const described = [];
    for (const board of inProject.sort((a, b) => a.title.localeCompare(b.title))) {
      const draft = await storage.drafts.get(board.id);
      const revisions = await storage.revisions.listByBoard(board.id);
      const frozen = [];
      for (const revision of revisions) {
        const scene = await storage.revisions.scene(revision.id);
        const stored = await storage.revisions.pdf(revision.id);
        frozen.push({
          seq: revision.seq,
          label: revision.label,
          date: revision.date,
          description: revision.description,
          pdfEngine: revision.pdfEngine,
          pdfFileName: revision.pdfFileName,
          issuedAt: revision.issuedAt,
          contentHash: revision.contentHash,
          pdfBlob: revision.pdfBlob,
          pdf: [...new Uint8Array(stored.bytes)],
          elements: scene.elements,
          appState: scene.appState,
          files: await Promise.all(
            scene.files.map(async (file) => [
              file.id,
              [...new Uint8Array(await file.blob.arrayBuffer())],
            ]),
          ),
        });
      }
      const files = await storage.blobs.getFiles(draft?.fileIds ?? []);
      described.push({
        place: folderPath(board.folderId),
        title: board.title,
        number: board.number,
        stripVariant: board.stripVariant,
        createdAt: board.createdAt,
        updatedAt: board.updatedAt,
        draftHash: board.draftHash,
        issuedHash: board.issuedHash,
        searchText: board.searchText,
        elements: draft?.elements,
        appState: draft?.appState,
        files: await Promise.all(
          files.map(async (file) => [file.id, [...new Uint8Array(await file.blob.arrayBuffer())]]),
        ),
        revisions: frozen,
      });
    }
    out.push({
      ...settings,
      folders: folders
        .filter((folder) => folder.projectId === project.id)
        .map((folder) => folderPath(folder.id))
        .sort(),
      boards: described,
    });
  }
  return out;
}

async function allIds(db: OpenedStorage["db"]): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const table of [db.projects, db.folders, db.boards, db.revisions]) {
    for (const key of await table.toCollection().primaryKeys()) ids.add(String(key));
  }
  return ids;
}

describe("export everything, import into an empty device (EXP-1, EXP-2, EXP-3)", () => {
  it("gives the same tree, numbers, revisions, byte-identical PDFs and drawings, all under new ids", async () => {
    const from = await source();
    await populate(from.storage);
    const { bytes, outcome } = await exportZip(from.storage, { kind: "all" });
    expect(outcome.boards).toBe(3);
    expect(outcome.revisions).toBe(2);

    const to = await emptyTarget();
    const imported = readExportZip(bytes);
    const result = await to.storage.imports.importExport(imported);
    expect(result).toMatchObject({
      projectNames: ["Unfiled", "Pump Station"],
      boards: 3,
      revisions: 2,
    });

    expect(await describeTree(to.storage)).toEqual(await describeTree(from.storage));

    // Every id is new, apart from the built-in Unfiled project, which is the same everywhere.
    const before = await allIds(from.db);
    const after = await allIds(to.db);
    const shared = [...after].filter((id) => before.has(id));
    expect(shared).toEqual([UNFILED_PROJECT_ID]);
    // What was in the Trash did not travel.
    expect(await to.storage.trash.count()).toBe(0);
    expect((await to.storage.boards.listAll()).map((board) => board.title)).not.toContain(
      "Deleted board",
    );
  });

  it("puts what the export had in Unfiled into Unfiled, and makes a project name its own", async () => {
    const from = await source();
    await populate(from.storage);
    const { bytes } = await exportZip(from.storage, { kind: "all" });
    const to = await emptyTarget();
    await to.storage.projects.create({ name: "pump station" });
    await to.storage.imports.importExport(readExportZip(bytes));
    const names = (await to.storage.projects.list()).map((project) => project.name);
    expect(names).toEqual(["Unfiled", "pump station", "Pump Station (2)"]);
    const unfiled = (await to.storage.boards.listAll()).filter(
      (board) => board.projectId === UNFILED_PROJECT_ID,
    );
    expect(unfiled.map((board) => board.title)).toEqual(["Quick idea"]);
  });

  it("imports the same zip twice as two copies that do not depend on each other", async () => {
    const from = await source();
    const { inlet } = await populate(from.storage);
    const { bytes } = await exportZip(from.storage, {
      kind: "project",
      projectId: inlet.projectId,
    });
    const to = await emptyTarget();
    const first = await to.storage.imports.importExport(readExportZip(bytes));
    const second = await to.storage.imports.importExport(readExportZip(bytes));
    expect(first.projectNames).toEqual(["Pump Station"]);
    expect(second.projectNames).toEqual(["Pump Station (2)"]);
    expect(first.projectIds[0]).not.toBe(second.projectIds[0]);

    const boards = await to.storage.boards.listAll();
    expect(boards).toHaveLength(4);
    const copyOf = (projectId: string | undefined) =>
      boards.find((board) => board.projectId === projectId && board.number === "SK-001");
    const one = copyOf(first.projectIds[0]);
    const two = copyOf(second.projectIds[0]);
    if (!one || !two) throw new Error("both copies are there");
    // A change to one copy leaves the other as it was.
    await to.storage.drafts.save({ boardId: one.id, elements: [], appState: {}, files: [] });
    await to.storage.boards.rename(one.id, "Changed");
    // Issuing C1 made its frozen board (five elements) the draft; withdrawing it left that.
    expect((await to.storage.drafts.get(two.id))?.elements.length).toBe(5);
    expect((await to.storage.boards.get(two.id))?.title).toBe("Inlet manifold");
    expect(await to.storage.revisions.listByBoard(two.id)).toHaveLength(2);
    const folders = await to.storage.folders.listAll();
    expect(new Set(folders.map((folder) => folder.projectId)).size).toBe(2);
  });

  it("refuses a zip from a newer format version and writes nothing", async () => {
    const from = await source();
    await populate(from.storage);
    const { bytes } = await exportZip(from.storage, { kind: "all" });
    const entries = Object.fromEntries(readZip(bytes));
    const manifest = JSON.parse(new TextDecoder().decode(entries["Triya Board/triya.json"]));
    entries["Triya Board/triya.json"] = new TextEncoder().encode(
      formatJson({ ...manifest, formatVersion: 2 }),
    );
    const newer = zipSync(entries);

    const to = await emptyTarget();
    const before = await snapshot(to.db);
    expect(() => readExportZip(newer)).toThrow(ImportError);
    expect(() => readExportZip(newer)).toThrow(/newer version of Triya Board/);
    expect(await snapshot(to.db)).toEqual(before);
  });

  it("refuses a partial or damaged zip and writes nothing", async () => {
    const from = await source();
    await populate(from.storage);
    const { bytes } = await exportZip(from.storage, { kind: "all" });
    expect(() => readExportZip(bytes.subarray(0, bytes.length - 200))).toThrow(ImportError);

    const entries = Object.fromEntries(readZip(bytes));
    const pdfPath = Object.keys(entries).find((path) => path.endsWith("Rev P2 Inlet manifold.pdf"));
    if (pdfPath) delete entries[pdfPath];
    expect(() => readExportZip(zipSync(entries))).toThrow(/is missing/);
  });

  it("writes nothing at all when the import fails part of the way", async () => {
    const from = await source();
    await populate(from.storage);
    const { bytes } = await exportZip(from.storage, { kind: "all" });
    const to = await emptyTarget();
    const before = await snapshot(to.db);
    const restore = failWritesTo(to.db.revisions, "creating");
    await expect(to.storage.imports.importExport(readExportZip(bytes))).rejects.toThrow();
    restore();
    expect(await snapshot(to.db)).toEqual(before);
  });
});

describe("partial exports (EXP-2)", () => {
  it("hold only their subtree and are not backups", async () => {
    const from = await source();
    const { sketches, piping, layout } = await populate(from.storage);
    const listing = async (scope: Parameters<typeof writeExport>[1]) => {
      const { bytes, outcome } = await exportZip(from.storage, scope);
      expect(
        JSON.parse(new TextDecoder().decode(readZip(bytes).get("Triya Board/triya.json"))),
      ).toMatchObject({
        scope: scope.kind,
      });
      return {
        outcome,
        files: [...readZip(bytes).keys()].filter((path) => !path.endsWith("triya.json")),
      };
    };
    const folder = await listing({ kind: "folder", folderId: piping.id });
    expect(folder.files.every((path) => path.startsWith("Triya Board/Pump Station/"))).toBe(true);
    expect(folder.files.filter((path) => path.endsWith(".excalidraw"))).toHaveLength(3);
    expect(folder.outcome.plan.projects[0]?.manifest.folders.map((entry) => entry.id)).toEqual([
      sketches.id,
      piping.id,
    ]);
    const board = await listing({ kind: "board", boardId: layout.id });
    expect(board.files.sort()).toEqual([
      "Triya Board/Pump Station/Sketches/SK-002 Layout/SK-002 Layout.excalidraw",
      "Triya Board/Pump Station/project.json",
    ]);
  });
});

describe("the personal library in backups (STO-4)", () => {
  const picture = { id: "logo-file", mimeType: "image/png", bytes: new Uint8Array([7, 7, 7]) };

  async function withLibrary(storage: Storage) {
    await storage.library.add(
      [
        { id: "item-pump", name: "Pump", elements: [rectangle("p1"), label("p2", "P")] },
        { id: "item-logo", name: "Logo", elements: [image("l1", picture.id)] },
      ],
      [picture],
    );
  }

  it("a full export holds library.excalidrawlib, a standard library with the items and their pictures", async () => {
    const from = await source();
    await withLibrary(from.storage);
    const { bytes } = await exportZip(from.storage, { kind: "all" });
    const text = new TextDecoder().decode(readZip(bytes).get("Triya Board/library.excalidrawlib"));
    const library = JSON.parse(text);
    expect(library).toMatchObject({ type: "excalidrawlib", version: 2 });
    expect(
      library.libraryItems.map((item: { id: string; name: string }) => [item.id, item.name]),
    ).toEqual([
      ["item-pump", "Pump"],
      ["item-logo", "Logo"],
    ]);
    expect(library.files["logo-file"].dataURL).toBe("data:image/png;base64,BwcH");
  });

  it("a full import restores it, merged into the library there, and adds nothing the second time", async () => {
    const from = await source();
    await withLibrary(from.storage);
    const { bytes } = await exportZip(from.storage, { kind: "all" });

    const to = await emptyTarget();
    await to.storage.library.add([{ id: "item-pump", name: "Pump (mine)", elements: [] }]);
    await to.storage.library.add([{ id: "own", name: "Own", elements: [rectangle("o")] }]);
    const first = await to.storage.imports.importExport(readExportZip(bytes));
    expect(first.libraryItems).toBe(1);
    const names = (await to.storage.library.list()).map((item) => item.name).sort();
    expect(names).toEqual(["Logo", "Own", "Pump (mine)"]);
    const logo = await to.storage.blobs.get(picture.id);
    expect([...new Uint8Array(logo?.bytes ?? new ArrayBuffer(0))]).toEqual([7, 7, 7]);

    const second = await to.storage.imports.importExport(readExportZip(bytes));
    expect(second.libraryItems).toBe(0);
    expect(await to.storage.library.list()).toHaveLength(3);
  });

  it("a partial export has no library", async () => {
    const from = await source();
    const { layout } = await populate(from.storage);
    await withLibrary(from.storage);
    const { bytes } = await exportZip(from.storage, { kind: "board", boardId: layout.id });
    expect(readZip(bytes).has("Triya Board/library.excalidrawlib")).toBe(false);
  });
});
