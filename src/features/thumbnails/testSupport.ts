import type { ThumbnailRecord } from "@/core/model";
import type { NewThumbnail, Storage } from "@/storage";
import type { PaintDeps, Painter } from "./paint";
import type { QuietWatch } from "./quiet";
import type { ThumbnailJob } from "./trace";

/** Helpers for the unit tests of thumbnail making. */

/** Thumbnails kept in memory, as the storage layer keeps them. */
export function memoryThumbnails(boards: () => Iterable<string> = () => []) {
  const rows = new Map<string, ThumbnailRecord>();
  let time = 0;
  const thumbnails: Storage["thumbnails"] = {
    get: async (boardId) => rows.get(boardId),
    versions: async () => new Map([...rows].map(([id, row]) => [id, row.draftHash])),
    put: async (picture: NewThumbnail) => {
      const known = new Set(boards());
      if (known.size > 0 && !known.has(picture.boardId)) return false;
      rows.set(picture.boardId, { ...picture, madeAt: time++ });
      return true;
    },
    forget: async (boardId) => void rows.delete(boardId),
  };
  return { rows, thumbnails };
}

/** A pointer the test presses and lifts; quiet whenever it is up. */
export function fakeWatch() {
  let down = false;
  let presses = 0;
  const waiting: (() => void)[] = [];
  const watch: QuietWatch = {
    pointerDown: () => down,
    presses: () => presses,
    whenQuiet: () =>
      down ? new Promise<void>((resolve) => waiting.push(resolve)) : Promise.resolve(),
  };
  return {
    watch,
    press() {
      down = true;
      presses += 1;
    },
    lift() {
      down = false;
      for (const resolve of waiting.splice(0)) resolve();
    },
  };
}

/** A painter that draws nothing but says what it was asked. */
export function fakePainter() {
  const drawn: { elements: number; files: number }[] = [];
  const picture = {
    bytes: new Uint8Array([1, 2, 3, 4]).buffer as ArrayBuffer,
    mimeType: "image/webp",
    width: 480,
    height: 270,
  };
  const painter: Painter = {
    renderThumbnail: async (elements, files) => {
      drawn.push({ elements: elements.length, files: Object.keys(files).length });
      return picture;
    },
    renderStoredThumbnail: async (elements, files) => {
      drawn.push({ elements: elements.length, files: files.length });
      return picture;
    },
  };
  return { painter, drawn };
}

/** Deps for paint jobs: a clock the test moves, and every job recorded. */
export function fakeDeps(watch: QuietWatch, painter: Painter, critical = false) {
  const clock = { time: 100_000 };
  const jobs: ThumbnailJob[] = [];
  const deps: PaintDeps = {
    watch,
    painter: async () => painter,
    storageCritical: async () => critical,
    now: () => clock.time,
    record: (job) => void jobs.push(job),
  };
  return { deps, clock, jobs };
}
