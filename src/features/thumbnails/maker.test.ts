import { describe, expect, it } from "vitest";
import { THUMBNAIL_MAX_ELEMENTS, THUMBNAIL_MIN_INTERVAL_MS } from "@/core/limits";
import { emptyDraftHash } from "@/core/thumbnails";
import type { BinaryFiles } from "@/excalidraw";
import type { SavedDraft } from "./maker";
import { createThumbnailMaker } from "./maker";
import { fakeDeps, fakePainter, fakeWatch, memoryThumbnails } from "./testSupport";

/** The editor's side of UI-19: a picture follows each save that changed the drawing. */

function canvasWith(count: number) {
  const state = { count, gone: false, cursor: "up" as "up" | "down" };
  const canvas: SavedDraft["canvas"] = {
    getElements: () =>
      Array.from({ length: state.count }, (_, index) => ({
        id: `e${index}`,
        type: "rectangle",
      })) as never,
    getFiles: () => ({ f1: { id: "f1" } }) as unknown as BinaryFiles,
    snapshotScene: () =>
      state.gone
        ? undefined
        : { elements: [], appState: {}, fingerprint: "x", contentFingerprint: "x" },
    getAppState: () => ({ cursorButton: state.cursor }) as never,
  };
  return { canvas, state };
}

function setUp(options: { critical?: boolean } = {}) {
  const pointer = fakeWatch();
  const { painter, drawn } = fakePainter();
  const { deps, clock, jobs } = fakeDeps(pointer.watch, painter, options.critical);
  const waits: number[] = [];
  const maker = createThumbnailMaker({
    ...deps,
    wait: async (ms) => {
      waits.push(ms);
      // A real turn of the event loop, so a test can lift the pointer in between.
      await new Promise((resolve) => setTimeout(resolve, 0));
      clock.time += ms;
    },
  });
  const store = memoryThumbnails();
  const { canvas, state } = canvasWith(3);
  const save = (draftHash: string): SavedDraft => ({
    storage: { thumbnails: store.thumbnails },
    boardId: "board-1",
    canvas,
    draftHash,
  });
  return { pointer, drawn, clock, jobs, waits, maker, store, state, save };
}

describe("thumbnail maker", () => {
  it("makes a picture after a save, with the draft hash of that save", async () => {
    const test = setUp();
    test.maker.noteSaved(test.save("h1"));
    await test.maker.settled();
    expect(test.drawn).toEqual([{ elements: 3, files: 1 }]);
    expect(test.store.rows.get("board-1")).toMatchObject({
      draftHash: "h1",
      mimeType: "image/webp",
    });
    expect(test.jobs.map((job) => [job.by, job.outcome])).toEqual([["editor", "made"]]);
  });

  it("does not make it again when nothing changed, as after a save of the view alone", async () => {
    const test = setUp();
    test.maker.noteSaved(test.save("h1"));
    await test.maker.settled();
    test.clock.time += THUMBNAIL_MIN_INTERVAL_MS * 3;
    test.maker.noteSaved(test.save("h1"));
    await test.maker.settled();
    expect(test.drawn).toHaveLength(1);
  });

  it("does not make it again for a picture already stored, made by another window", async () => {
    const test = setUp();
    await test.store.thumbnails.put({
      boardId: "board-1",
      draftHash: "h1",
      bytes: new ArrayBuffer(1),
      mimeType: "image/webp",
      width: 480,
      height: 270,
    });
    test.maker.noteSaved(test.save("h1"));
    await test.maker.settled();
    expect(test.drawn).toHaveLength(0);
    expect(test.jobs.map((job) => job.outcome)).toEqual(["unchanged"]);
  });

  it("makes at most one picture in ten seconds, and always pictures the last save", async () => {
    const test = setUp();
    test.maker.noteSaved(test.save("h1"));
    await test.maker.settled();
    const firstAt = test.clock.time;
    test.maker.noteSaved(test.save("h2"));
    test.maker.noteSaved(test.save("h3"));
    await test.maker.settled();
    expect(test.drawn).toHaveLength(2);
    expect(test.store.rows.get("board-1")?.draftHash).toBe("h3");
    expect(test.jobs[1]?.startedAt).toBeGreaterThanOrEqual(firstAt + THUMBNAIL_MIN_INTERVAL_MS);
  });

  it("never starts while a pointer is down, and starts once it is lifted", async () => {
    const test = setUp();
    test.pointer.press();
    test.maker.noteSaved(test.save("h1"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(test.drawn).toHaveLength(0);
    test.pointer.lift();
    await test.maker.settled();
    expect(test.drawn).toHaveLength(1);
    expect(test.jobs[0]?.pointerDownAtStart).toBe(false);
  });

  it("waits while the canvas says a pointer is down, even one the page did not see go down", async () => {
    const test = setUp();
    test.state.cursor = "down";
    test.maker.noteSaved(test.save("h1"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(test.drawn).toHaveLength(0);
    test.state.cursor = "up";
    await test.maker.settled();
    expect(test.drawn).toHaveLength(1);
  });

  it("drops the picture of a board that has nothing on it any more", async () => {
    const test = setUp();
    test.maker.noteSaved(test.save("h1"));
    await test.maker.settled();
    test.clock.time += THUMBNAIL_MIN_INTERVAL_MS;
    test.maker.noteSaved(test.save(await emptyDraftHash()));
    await test.maker.settled();
    expect(test.store.rows.has("board-1")).toBe(false);
    expect(test.jobs.map((job) => job.outcome)).toEqual(["made", "blank"]);
  });

  it("draws no picture of a board past the size limit, and remembers that for this draft", async () => {
    const test = setUp();
    test.state.count = THUMBNAIL_MAX_ELEMENTS + 1;
    test.maker.noteSaved(test.save("h1"));
    await test.maker.settled();
    expect(test.drawn).toHaveLength(0);
    expect(test.store.rows.get("board-1")).toMatchObject({ draftHash: "h1", width: 0 });
    expect(test.store.rows.get("board-1")?.bytes.byteLength).toBe(0);
  });

  it("makes nothing when storage is nearly full (STO-5)", async () => {
    const test = setUp({ critical: true });
    test.maker.noteSaved(test.save("h1"));
    await test.maker.settled();
    expect(test.drawn).toHaveLength(0);
    expect(test.store.rows.size).toBe(0);
    expect(test.jobs.map((job) => job.outcome)).toEqual(["skipped"]);
  });

  it("makes nothing once the canvas has left the screen", async () => {
    const test = setUp();
    test.state.gone = true;
    test.maker.noteSaved(test.save("h1"));
    await test.maker.settled();
    expect(test.drawn).toHaveLength(0);
  });
});
