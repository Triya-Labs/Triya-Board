import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { THUMBNAIL_BACKFILL_PER_VISIT } from "@/core/limits";
import type { TestStorage } from "@/storage/testSupport";
import { fileWithId, image, openTestStorage, rectangle } from "@/storage/testSupport";
import { backfillThumbnails } from "./backfill";
import { fakeDeps, fakePainter, fakeWatch } from "./testSupport";

/** Home's side of UI-19: pictures for boards that have none, a few at a time. */

const opened: TestStorage[] = [];
afterEach(() => {
  for (const { storage } of opened.splice(0)) storage.close();
});

async function boardsWithDrawings(count: number) {
  const test = await openTestStorage();
  opened.push(test);
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const board = await test.storage.boards.create({ title: `Board ${index}` });
    await test.storage.drafts.save({
      boardId: board.id,
      elements: [rectangle(`r${index}`), image(`i${index}`, "f")],
      appState: {},
      files: [fileWithId("f", [9, 9])],
    });
    ids.push(board.id);
  }
  return { test, ids };
}

function deps(options: { cancelled?: () => boolean } = {}) {
  const pointer = fakeWatch();
  const { painter, drawn } = fakePainter();
  const fake = fakeDeps(pointer.watch, painter);
  return {
    ...fake,
    pointer,
    drawn,
    deps: { ...fake.deps, cancelled: options.cancelled ?? (() => false) },
  };
}

describe("thumbnail backfill on Home", () => {
  it("makes at most ten pictures a visit, the most recently opened boards first", async () => {
    const { test, ids } = await boardsWithDrawings(15);
    const job = deps();
    const looked = await backfillThumbnails(test.storage, job.deps);
    expect(looked).toBe(THUMBNAIL_BACKFILL_PER_VISIT);
    expect(job.drawn).toHaveLength(THUMBNAIL_BACKFILL_PER_VISIT);
    // Each picture is drawn from the stored draft with its pictures.
    expect(job.drawn[0]).toEqual({ elements: 2, files: 1 });
    const pictured = [...(await test.storage.thumbnails.versions()).keys()];
    expect(pictured.sort()).toEqual([...ids].reverse().slice(0, 10).sort());
    expect(job.jobs.every((entry) => entry.by === "home" && entry.outcome === "made")).toBe(true);

    // The next visit makes the rest, and then there is nothing left to do.
    expect(await backfillThumbnails(test.storage, job.deps)).toBe(5);
    expect(await backfillThumbnails(test.storage, job.deps)).toBe(0);
    expect(job.drawn).toHaveLength(15);
  });

  it("leaves blank boards and up-to-date pictures alone, and remakes outdated ones", async () => {
    const { test, ids } = await boardsWithDrawings(2);
    await test.storage.boards.create({ title: "Blank" });
    const [first = "", second = ""] = ids;
    const firstHash = (await test.storage.boards.get(first))?.draftHash ?? "";
    const picture = { bytes: new ArrayBuffer(1), mimeType: "image/webp", width: 480, height: 270 };
    await test.storage.thumbnails.put({ boardId: first, draftHash: firstHash, ...picture });
    await test.storage.thumbnails.put({ boardId: second, draftHash: "outdated", ...picture });
    const job = deps();
    expect(await backfillThumbnails(test.storage, job.deps)).toBe(1);
    expect((await test.storage.thumbnails.get(second))?.draftHash).toBe(
      (await test.storage.boards.get(second))?.draftHash,
    );
  });

  it("stops between pictures once Home has left the screen", async () => {
    const { test } = await boardsWithDrawings(5);
    let left = false;
    const job = deps({ cancelled: () => left });
    job.deps.record = (entry) => {
      job.jobs.push(entry);
      left = true;
    };
    expect(await backfillThumbnails(test.storage, job.deps)).toBe(1);
    expect(job.drawn).toHaveLength(1);
  });

  it("waits while a pointer is down", async () => {
    const { test } = await boardsWithDrawings(1);
    const job = deps();
    job.pointer.press();
    const running = backfillThumbnails(test.storage, job.deps);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(job.drawn).toHaveLength(0);
    job.pointer.lift();
    expect(await running).toBe(1);
    expect(job.jobs[0]?.pointerDownAtStart).toBe(false);
  });

  it("does not load the canvas at all when every picture is there", async () => {
    const { test } = await boardsWithDrawings(1);
    const job = deps();
    await backfillThumbnails(test.storage, job.deps);
    let loaded = 0;
    job.deps.painter = async () => {
      loaded += 1;
      throw new Error("not needed");
    };
    expect(await backfillThumbnails(test.storage, job.deps)).toBe(0);
    expect(loaded).toBe(0);
  });
});
