import {
  emptyLibraryFile,
  formatJson,
  planExport,
  ROOT_DIR,
  triyaManifest,
} from "@/core/dataFormat";
import { EXCALIDRAW_FILE_SOURCE } from "@/core/drawingFile";
import { sha256Hex } from "@/core/hash";
import { MIRROR_MANIFEST_SAVE_MS } from "@/core/limits";
import type { DesiredFile, MirrorEntry, MirrorManifest } from "@/core/mirror";
import {
  dirsAbove,
  MIRROR_MANIFEST_PATH,
  mirrorManifest,
  mirrorTargets,
  planMirrorRun,
  unusedDirs,
} from "@/core/mirror";
import type { DirectoryWriter } from "@/format/directoryWriter";
import type { ExportSource } from "@/format/exportTree";
import { drawingText } from "@/format/exportTree";

/**
 * One run of the folder mirror (STO-2, ARCHITECTURE §10.3): brings the folder up to date with
 * everything in the app, writing only what changed since the last run. The first run, with no
 * bookkeeping yet, writes everything: the same folders and files as a zip of everything.
 *
 * Every step is recorded in the bookkeeping only once it has succeeded, and the bookkeeping is
 * saved even when a step fails, so a run that stops half-way leaves it true to the folder and
 * the next run carries on from there.
 */

export interface MirrorSource extends ExportSource {
  /** The ids of every project, board and revision that is in the app's Trash. */
  trashedIds(): Promise<ReadonlySet<string>>;
}

export interface MirrorJobOptions {
  readonly appVersion: string;
  readonly now?: () => number;
  /** Called as files are written, with how many are done and how many there are. */
  readonly onProgress?: (done: number, total: number) => void;
  /** Asked between files. True ends the run early, for example when the folder was unlinked. */
  readonly shouldStop?: () => boolean;
  /** Awaited between files: the run waits until it resolves, for example while a pointer is down. */
  readonly pause?: () => Promise<void>;
}

export interface MirrorJobOutcome {
  /** When reading began: the mirror holds everything up to this moment. */
  readonly startedAt: number;
  readonly written: number;
  readonly movedToTrash: number;
  readonly removed: number;
  /** The run ended early because `shouldStop` said so. */
  readonly stopped: boolean;
  readonly manifest: MirrorManifest;
}

/** Lets the page breathe between files, without the timer throttling of a hidden window. */
const breathe = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });

const encoder = new TextEncoder();
const lower = (path: string) => path.toLowerCase();

export async function runMirrorJob(
  source: MirrorSource,
  target: DirectoryWriter,
  previous: MirrorManifest | null,
  options: MirrorJobOptions,
): Promise<MirrorJobOutcome> {
  const now = options.now ?? Date.now;
  const startedAt = now();
  const input = await source.records();
  const plan = planExport(input, { kind: "all" });
  const targets = mirrorTargets(plan, input, options.appVersion);
  const run = planMirrorRun(previous, targets, await source.trashedIds());

  const entries = new Map((previous?.files ?? []).map((entry) => [entry.key, entry]));
  const dirs = new Set(previous?.dirs ?? []);
  const stale = new Set(previous?.stale ?? []);
  let dirty = previous === null;
  let savedAt = now();
  let written = 0;
  let movedToTrash = 0;
  let removed = 0;
  let stopped = false;

  const manifest = () => mirrorManifest(entries.values(), dirs, stale, now());
  const save = async () => {
    await target.writeFile(MIRROR_MANIFEST_PATH, formatJson(manifest()));
    savedAt = now();
    dirty = false;
  };
  const noteDirs = (path: string) => {
    for (const dir of dirsAbove(path)) dirs.add(dir);
  };
  /** Removes a file of the mirror; one that cannot be removed now is tried again next run. */
  const remove = async (path: string) => {
    try {
      await target.removeFile(path);
      stale.delete(path);
    } catch (error) {
      console.error(`The mirror could not remove “${path}”`, error);
      stale.add(path);
    }
    dirty = true;
  };

  const produce = async (file: DesiredFile): Promise<Uint8Array<ArrayBuffer>> => {
    switch (file.kind) {
      case "triya":
        return encoder.encode(formatJson(triyaManifest(plan.scope, options.appVersion, startedAt)));
      case "library":
        return encoder.encode(emptyLibraryFile(EXCALIDRAW_FILE_SOURCE));
      case "project":
        return encoder.encode(file.text ?? "");
      case "draft":
        return encoder.encode(await drawingText(source, await source.draft(file.ref)));
      case "revision-scene":
        return encoder.encode(await drawingText(source, await source.revisionScene(file.ref)));
      case "revision-pdf":
        return new Uint8Array(await source.revisionPdf(file.ref));
    }
  };

  let failure: unknown = null;
  try {
    await target.mkdir(ROOT_DIR);
    if (!dirs.has(ROOT_DIR)) {
      dirs.add(ROOT_DIR);
      dirty = true;
    }

    // Deleted boards and withdrawn revisions first, before anything new can take their place.
    for (const move of run.trashMoves) {
      const bytes = await target.readFile(move.entry.path);
      if (bytes) {
        await target.writeFile(move.to, bytes);
        noteDirs(move.to);
        entries.set(move.entry.key, { ...move.entry, path: move.to });
        movedToTrash += 1;
      } else {
        // Someone removed it from the folder already: there is nothing to keep.
        entries.delete(move.entry.key);
      }
      dirty = true;
      if (bytes) await remove(move.entry.path);
    }

    for (const dir of run.mkdirs) {
      await target.mkdir(dir);
      dirs.add(dir);
      dirty = true;
    }

    let done = 0;
    options.onProgress?.(0, run.writes.length);
    for (const { file, previous: before } of run.writes) {
      if (options.shouldStop?.()) {
        stopped = true;
        break;
      }
      const bytes = await produce(file);
      const hash = await sha256Hex(bytes);
      const entry: MirrorEntry = {
        path: file.path,
        key: file.key,
        stamp: file.stamp,
        hash,
        size: bytes.byteLength,
        owners: file.owners,
        ...(file.boardDir ? { boardDir: file.boardDir } : {}),
        ...(file.revisionDir ? { revisionDir: file.revisionDir } : {}),
      };
      if (before && before.path === file.path && before.hash === hash) {
        // The content is what the folder has: nothing to write.
        entries.set(file.key, entry);
      } else {
        const moved = before && before.path !== file.path;
        // Only the case of a name changed: on Windows and macOS that is the same file, so the
        // old one goes first, or removing it would remove the new one.
        const sameName = moved && lower(before.path) === lower(file.path);
        if (sameName) await remove(before.path);
        try {
          await target.writeFile(file.path, bytes);
        } catch (error) {
          // A file that is no one's in the bookkeeping may have been left there, empty.
          if (!before || before.path !== file.path) {
            stale.add(file.path);
            dirty = true;
          }
          throw error;
        }
        noteDirs(file.path);
        entries.set(file.key, entry);
        written += 1;
        if (moved && !sameName && !run.finalPaths.has(lower(before.path))) {
          await remove(before.path);
        }
      }
      dirty = true;
      done += 1;
      options.onProgress?.(done, run.writes.length);
      if (now() - savedAt >= MIRROR_MANIFEST_SAVE_MS) await save();
      await breathe();
      await options.pause?.();
    }

    if (!stopped) {
      // Boards and revisions gone for good: out of the app's Trash, so out of `_Trash` too.
      for (const entry of run.removals) {
        entries.delete(entry.key);
        dirty = true;
        removed += 1;
        // A file of this run may have taken its place already.
        if (!run.finalPaths.has(lower(entry.path))) await remove(entry.path);
      }
      for (const path of run.stale) {
        if (run.finalPaths.has(lower(path))) {
          stale.delete(path);
          dirty = true;
        } else {
          await remove(path);
        }
      }
      for (const dir of unusedDirs([...dirs], targets, [...entries.values()])) {
        if (await target.removeEmptyDir(dir)) {
          dirs.delete(dir);
          dirty = true;
        }
      }
    }
  } catch (error) {
    failure = error;
  }

  // The bookkeeping says what the folder holds, also after a failure.
  if (dirty) {
    try {
      await save();
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure !== null) throw failure;
  await target.close();
  return { startedAt, written, movedToTrash, removed, stopped, manifest: manifest() };
}
