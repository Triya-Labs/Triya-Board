import { MIRROR_DEBOUNCE_MS, MIRROR_SAFETY_INTERVAL_MS } from "@/core/limits";
import type { MirrorLink, MirrorManifest, MirrorProblemKind } from "@/core/mirror";
import { MIRROR_MANIFEST_PATH, parseMirrorManifest } from "@/core/mirror";
import type { DirectoryHandleLike } from "@/format/directoryWriter";
import { createDirectoryWriter, isNotFound } from "@/format/directoryWriter";
import { storageSource } from "@/format/exportTree";
import type { Storage } from "@/storage";
import { onStoredChange } from "@/storage/changeSignal";
import type { MirrorSource } from "./job";
import { runMirrorJob } from "./job";

/**
 * The folder mirror's runner (STO-2, ARCHITECTURE §10.3): in each window of the app it asks for
 * the `triya-mirror` Web Lock, and the one window that holds it writes the mirror. That window
 * runs the job a moment after each change to stored work, in any window, and now and then in
 * case it missed one. When it closes, another window takes the lock and carries on.
 *
 * Nothing here runs while a pointer is down: a run follows a save, and saves follow pointer-up.
 * A problem with the folder is recorded for the backup status and never stops drawing or
 * saving.
 */

export const MIRROR_LOCK = "triya-mirror";
const CHANNEL_NAME = "triya-mirror";

export interface MirrorRuntimeState {
  /** This window writes the mirror (`runner`) or waits to (`standby`). */
  readonly role: "runner" | "standby";
  /** A run is going on in this window. */
  readonly running: boolean;
  /** Files written so far in this run, and how many it writes. */
  readonly progress: { readonly done: number; readonly total: number } | null;
  /** Runs finished in this window. */
  readonly runs: number;
}

export interface MirrorRunnerOptions {
  readonly storage: Storage;
  readonly appVersion: string;
  /** The runtime state of this window changed. */
  readonly onState: (state: MirrorRuntimeState) => void;
  /** The mirror's stored status changed, here or in another window: read it again. */
  readonly onStatusChanged: () => void;
}

type PermissionAnswer = "granted" | "prompt" | "denied";

/** A linked folder, as the browser gives it: a directory handle that can be asked for access. */
export interface FolderHandle extends DirectoryHandleLike {
  queryPermission?(options: { mode: "readwrite" }): Promise<PermissionAnswer>;
  requestPermission?(options: { mode: "readwrite" }): Promise<PermissionAnswer>;
}

/** Whether the browser still lets the app write to the folder, without asking. */
export async function folderPermission(handle: FolderHandle): Promise<PermissionAnswer> {
  if (typeof handle.queryPermission !== "function") return "granted";
  return handle.queryPermission({ mode: "readwrite" });
}

/** The app's storage as the mirror reads it: the export's source and the Trash. */
export function mirrorSource(storage: Storage): MirrorSource {
  return {
    ...storageSource(storage),
    async trashedIds() {
      const ids = new Set<string>();
      for (const entry of await storage.trash.list()) {
        for (const id of entry.members.projectIds) ids.add(id);
        for (const id of entry.members.boardIds) ids.add(id);
        for (const id of entry.members.revisionIds ?? []) ids.add(id);
      }
      return ids;
    },
  };
}

let started = false;
let channel: BroadcastChannel | null = null;

/**
 * Pointers that are down in this window. While one is, a run does not start, and one that is
 * going waits between files: nothing of the mirror runs while someone draws.
 */
const pointersDown = new Set<number>();
let whenReleased: (() => void)[] = [];

function watchPointers(): void {
  const release = (event?: PointerEvent) => {
    if (event) pointersDown.delete(event.pointerId);
    else pointersDown.clear();
    if (pointersDown.size === 0) for (const resolve of whenReleased.splice(0)) resolve();
  };
  const options = { capture: true, passive: true } as const;
  window.addEventListener("pointerdown", (event) => pointersDown.add(event.pointerId), options);
  window.addEventListener("pointerup", release, options);
  window.addEventListener("pointercancel", release, options);
  // A pointer let go outside the window is not heard of: losing focus counts as letting go.
  window.addEventListener("blur", () => release());
}

/** Resolves once no pointer is down in this window. */
function pointersReleased(): Promise<void> {
  if (pointersDown.size === 0) return Promise.resolve();
  return new Promise((resolve) => {
    whenReleased = [...whenReleased, resolve];
  });
}

/** Asks the window that writes the mirror, this one or another, to bring it up to date now. */
export function kickMirror(): void {
  channel?.postMessage("run");
  localKick?.();
}

let localKick: (() => void) | undefined;

/** Starts the runner in this window, once. Later calls do nothing. */
export function startMirrorRunner(options: MirrorRunnerOptions): void {
  if (started) return;
  started = true;
  const { storage } = options;
  watchPointers();

  let state: MirrorRuntimeState = { role: "standby", running: false, progress: null, runs: 0 };
  const report = (changes: Partial<MirrorRuntimeState>) => {
    state = { ...state, ...changes };
    options.onState(state);
  };
  report({});

  let timer: ReturnType<typeof setTimeout> | undefined;
  let again = false;
  /** The bookkeeping of the last run, so the next does not read it from the folder again. */
  let known: { readonly linkId: string; readonly manifest: MirrorManifest | null } | null = null;
  let linkId: string | null = null;

  const schedule = (delay: number) => {
    if (state.role !== "runner") return;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void pointersReleased().then(run);
    }, delay);
  };

  const announceStatus = () => {
    channel?.postMessage("status");
    options.onStatusChanged();
  };

  const stillLinked = async (id: string) => (await storage.settings.get("mirror"))?.id === id;

  const recordProblem = async (link: MirrorLink, kind: MirrorProblemKind) => {
    if (!(await stillLinked(link.id))) return;
    const current = await storage.settings.get("mirrorStatus");
    const own = current?.linkId === link.id ? current : null;
    if (own?.problem?.kind === kind) return;
    await storage.settings.set("mirrorStatus", {
      linkId: link.id,
      lastWriteAt: own?.lastWriteAt ?? null,
      problem: { kind, at: Date.now() },
    });
    announceStatus();
  };

  const runLinked = async () => {
    const link = await storage.settings.get("mirror");
    linkId = link?.id ?? null;
    if (!link) return;
    const handle = link.handle as FolderHandle;
    let permission: PermissionAnswer;
    try {
      permission = await folderPermission(handle);
    } catch (error) {
      console.error("The mirror folder's permission could not be read", error);
      await recordProblem(link, isNotFound(error) ? "gone" : "denied");
      return;
    }
    if (permission !== "granted") {
      await recordProblem(link, permission === "prompt" ? "paused" : "denied");
      return;
    }
    try {
      const writer = createDirectoryWriter(handle);
      const manifest =
        known?.linkId === link.id
          ? known.manifest
          : parseMirrorManifest(
              await writer
                .readFile(MIRROR_MANIFEST_PATH)
                .then((bytes) => (bytes ? new TextDecoder().decode(bytes) : null)),
            );
      known = null;
      const outcome = await runMirrorJob(mirrorSource(storage), writer, manifest, {
        appVersion: options.appVersion,
        onProgress: (done, total) =>
          report({ progress: total > 0 && manifest === null ? { done, total } : null }),
        shouldStop: () => linkId !== link.id,
        pause: pointersReleased,
      });
      known = { linkId: link.id, manifest: outcome.manifest };
      if (outcome.stopped || !(await stillLinked(link.id))) return;
      await storage.settings.set("mirrorStatus", {
        linkId: link.id,
        lastWriteAt: outcome.startedAt,
        problem: null,
      });
      // The mirror is a backup of everything up to the moment the run began (STO-3).
      await storage.backup.recordFullBackup(outcome.startedAt);
      announceStatus();
    } catch (error) {
      known = null;
      console.error("The mirror could not be written", error);
      const name = (error as { readonly name?: unknown } | null)?.name;
      await recordProblem(
        link,
        isNotFound(error) ? "gone" : name === "NotAllowedError" ? "denied" : "failed",
      ).catch(() => undefined);
    }
  };

  const run = async () => {
    if (state.running) {
      again = true;
      return;
    }
    report({ running: true });
    try {
      do {
        again = false;
        await runLinked();
      } while (again);
    } catch (error) {
      console.error("The mirror run failed", error);
    } finally {
      report({ running: false, progress: null, runs: state.runs + 1 });
    }
  };

  localKick = () => {
    // The link may have changed: a run for the old one stops between files.
    void storage.settings.get("mirror").then((link) => {
      linkId = link?.id ?? null;
      schedule(0);
    });
  };

  if (typeof BroadcastChannel === "function") {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent) => {
      if (event.data === "run") localKick?.();
      if (event.data === "status") options.onStatusChanged();
    };
  }
  onStoredChange(() => schedule(MIRROR_DEBOUNCE_MS));

  const lookAgain = async () => {
    if (state.role !== "runner" || state.running) return;
    try {
      const [link, status, report] = await Promise.all([
        storage.settings.get("mirror"),
        storage.settings.get("mirrorStatus"),
        storage.backup.report(),
      ]);
      if (!link) return;
      // Changes made where this window could not hear of them, or a problem to try again.
      const problem = status?.linkId === link.id ? status.problem : null;
      if (report.status.kind !== "backed-up" || (problem && problem.kind !== "paused")) {
        schedule(0);
      }
    } catch (error) {
      console.error("The mirror could not look for changes", error);
    }
  };

  const becomeRunner = () => {
    report({ role: "runner" });
    // A moment after start-up, never in its way.
    schedule(MIRROR_DEBOUNCE_MS);
    setInterval(() => void lookAgain(), MIRROR_SAFETY_INTERVAL_MS);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void lookAgain();
    });
  };

  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) {
    becomeRunner();
    return;
  }
  // Held for as long as this window is open; the next window in line gets it after.
  void locks
    .request(MIRROR_LOCK, () => {
      becomeRunner();
      return new Promise<never>(() => undefined);
    })
    .catch((error: unknown) => console.error("The mirror lock could not be taken", error));
}
