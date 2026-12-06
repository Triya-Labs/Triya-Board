import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { ImportError } from "@/core/dataFormat";
import type { MirrorManifest } from "@/core/mirror";
import { runMirrorJob } from "@/mirror/job";
import { mirrorSource } from "@/mirror/runner";
import { MemoryFolder } from "@/mirror/testSupport";
import type { TestStorage } from "@/storage/testSupport";
import { openTestStorage, rectangle } from "@/storage/testSupport";
import { createDirectoryWriter } from "./directoryWriter";
import { readExportFolder } from "./index";

/** Import from a folder (EXP-3, STO-2): a mirror folder reads as a zip of everything does. */

const opened: TestStorage[] = [];
afterEach(() => {
  for (const entry of opened.splice(0)) entry.storage.close();
});

async function mirroredDevice() {
  const test = await openTestStorage();
  opened.push(test);
  const { storage } = test;
  const project = await storage.projects.create({ name: "Pump Station" });
  const board = await storage.boards.create({ projectId: project.id, title: "Inlet" });
  await storage.drafts.save({
    boardId: board.id,
    elements: [rectangle("r")],
    appState: {},
    files: [],
  });
  const gone = await storage.boards.create({ projectId: project.id, title: "Deleted" });
  const root = new MemoryFolder("Documents");
  let manifest: MirrorManifest | null = null;
  const run = async () => {
    const outcome = await runMirrorJob(
      mirrorSource(storage),
      createDirectoryWriter(root),
      manifest,
      {
        appVersion: "test",
      },
    );
    manifest = outcome.manifest;
  };
  await run();
  await storage.trash.trashBoard(gone.id);
  return { root, run };
}

describe("import from a folder", () => {
  it("reads a mirror picked as the folder that holds Triya Board, or as Triya Board itself, without its _Trash", async () => {
    const { root } = await mirroredDevice();
    const fromParent = await readExportFolder(root);
    expect(fromParent.projects.map((project) => project.name)).toEqual(["Unfiled", "Pump Station"]);
    expect(fromParent.projects[1]?.boards.map((board) => board.title).sort()).toEqual([
      "Deleted",
      "Inlet",
    ]);
    const fromRoot = await readExportFolder(await root.getDirectoryHandle("Triya Board"));
    expect(fromRoot.projects).toHaveLength(2);
  });

  it("leaves _Trash and the bookkeeping out", async () => {
    const { root, run } = await mirroredDevice();
    await run();
    const inside = await root.getDirectoryHandle("Triya Board");
    expect([...inside.entries.keys()]).toContain("_Trash");
    expect([...inside.entries.keys()]).toContain(".triya-mirror.json");
    const imported = await readExportFolder(root);
    expect(imported.projects[1]?.boards.map((board) => board.title)).toEqual(["Inlet"]);
  });

  it("refuses a folder that holds no export", async () => {
    const empty = new MemoryFolder("Pictures");
    await expect(readExportFolder(empty)).rejects.toBeInstanceOf(ImportError);
  });
});
