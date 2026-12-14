import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { planExport } from "@/core/dataFormat";
import { mirrorTargets } from "@/core/mirror";
import { searchBoards } from "@/core/search";
import type { TestStorage } from "@/storage/testSupport";
import { fileWithId, image, label, openTestStorage, rectangle } from "@/storage/testSupport";
import { storageSource, writeExport } from "./index";
import type { TreeWriter } from "./writer";

/**
 * Board thumbnails are a cache of this device (UI-19, D-075): no export, no folder mirror and no
 * search holds or finds them. Proven by comparing what each produces before and after every
 * board has a picture.
 */

const opened: TestStorage[] = [];
afterEach(() => {
  for (const { storage } of opened.splice(0)) storage.close();
});

/** Everything an export writes, path by path. */
async function exportTree(test: TestStorage): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const writer: TreeWriter = {
    mkdir: async (path) => void files.set(`${path}/`, ""),
    writeFile: async (path, data) =>
      void files.set(path, typeof data === "string" ? data : `bytes:${data.length}`),
    close: async () => undefined,
  };
  await writeExport(storageSource(test.storage), { kind: "all" }, writer, {
    appVersion: "test",
    now: () => 1_000,
  });
  return files;
}

async function what(test: TestStorage) {
  const input = await storageSource(test.storage).records();
  const plan = planExport(input, { kind: "all" });
  return {
    tree: await exportTree(test),
    plan,
    mirror: mirrorTargets(plan, input, "test"),
    search: searchBoards(input.boards, "webp quay"),
  };
}

describe("thumbnails are in no export, mirror or search", () => {
  it("leaves the export, the mirror's files and search results exactly as they were", async () => {
    const test = await openTestStorage();
    opened.push(test);
    const { storage } = test;
    const project = await storage.projects.create({ name: "Harbour" });
    const boards = [
      await storage.boards.create({ projectId: project.id, title: "Quay wall" }),
      await storage.boards.create({ title: "Pump" }),
    ];
    const hashes: string[] = [];
    for (const board of boards) {
      const saved = await storage.drafts.save({
        boardId: board.id,
        elements: [rectangle(`r-${board.id}`), label(`t-${board.id}`, "Quay"), image("i", "f")],
        appState: {},
        files: [fileWithId("f", [1, 2, 3])],
      });
      hashes.push(saved.draftHash);
    }

    const before = await what(test);
    for (const [index, board] of boards.entries()) {
      await storage.thumbnails.put({
        boardId: board.id,
        bytes: new TextEncoder().encode("webp thumbnail quay").buffer as ArrayBuffer,
        mimeType: "image/webp",
        draftHash: hashes[index] ?? "",
        width: 480,
        height: 270,
      });
    }
    const after = await what(test);

    expect(after.tree).toEqual(before.tree);
    expect([...after.tree.keys()].some((path) => /thumb/i.test(path))).toBe(false);
    expect(after.plan).toEqual(before.plan);
    expect(after.mirror).toEqual(before.mirror);
    expect(after.search).toEqual(before.search);
  });
});
