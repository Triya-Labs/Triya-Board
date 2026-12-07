import { create } from "zustand";
import type { StorageReading } from "@/core/backup";
import type { ExportScope, ImportedExport, ImportSummary } from "@/core/dataFormat";
import { exportFileName, ImportError, summariseImport } from "@/core/dataFormat";
import { MAX_IMPORT_FILE_BYTES } from "@/core/limits";
import type { MirrorLink, MirrorState } from "@/core/mirror";
import { mirrorState } from "@/core/mirror";
import type { FolderHandle, MirrorRuntimeState } from "@/mirror";
import type { BackupReport, Storage } from "@/storage";
import { openStorage, readStorage } from "@/storage";
import { BOARDS_CHANGED_EVENT } from "@/ui/appEvents";
import { showNotice } from "@/ui/noticeStore";
import { chooseSaveTarget } from "./saveTarget";

/**
 * The backup tools' state (STO-3, STO-5, EXP-2, EXP-3), shared by the status control and the
 * dialogs, which sit in different places on the editor's screen.
 */

export type BackupDialog =
  | { readonly kind: "backup" }
  | {
      readonly kind: "import-preview";
      readonly fileName: string;
      readonly imported: ImportedExport;
      readonly summary: ImportSummary;
    }
  | { readonly kind: "import-error"; readonly message: string };

export interface ExportProgress {
  readonly label: string;
  readonly done: number;
  readonly total: number;
}

interface BackupState {
  readonly report?: BackupReport;
  readonly reading?: StorageReading;
  readonly dialog?: BackupDialog;
  readonly progress?: ExportProgress;
  /** The reminder is on screen. */
  readonly reminder: boolean;
  /** It was on screen in this window already: it comes back after a day, not on every look. */
  readonly reminderSeen: boolean;
  /** Set while an import is being written. */
  readonly importing: boolean;
  /** The folder mirror (STO-2): linked or not, and how it is doing. */
  readonly mirror: MirrorState;
  /** The linked folder, kept here so that a tap can ask for access at once. */
  readonly mirrorLink?: MirrorLink;
  /** This window's part in writing the mirror, once the mirror code is loaded. */
  readonly mirrorRuntime?: MirrorRuntimeState;
}

export const useBackup = create<BackupState>(() => ({
  reminder: false,
  reminderSeen: false,
  importing: false,
  mirror: { kind: "off" },
}));

const set = (changes: Partial<BackupState>) => useBackup.setState(changes);

/** Reads the backup status, the mirror's and the storage estimate again. */
export async function refreshBackup(storage?: Storage): Promise<void> {
  try {
    const opened = storage ?? (await openStorage());
    const [report, reading, link, mirrorStatus] = await Promise.all([
      opened.backup.report(),
      readStorage(),
      opened.settings.get("mirror"),
      opened.settings.get("mirrorStatus"),
    ]);
    const { reminderSeen, reminder } = useBackup.getState();
    const linked = link && mirrorAvailable() ? link : undefined;
    set({
      report,
      reading,
      reminder: reminder || (report.reminderDue && !reminderSeen),
      reminderSeen: reminderSeen || report.reminderDue,
      mirror: mirrorState(linked, mirrorStatus),
      mirrorLink: linked,
    });
    // Every window of the app takes part once a folder is linked; one of them writes.
    if (linked) void loadMirror(opened).catch(() => undefined);
  } catch (error) {
    console.error("The backup status could not be read", error);
  }
}

// ---------------------------------------------------------------------------------------------
// The folder mirror (STO-2)
// ---------------------------------------------------------------------------------------------

interface DirectoryPickerOptions {
  readonly id?: string;
  readonly mode?: "read" | "readwrite";
  readonly startIn?: string;
}

type DirectoryPicker = (options?: DirectoryPickerOptions) => Promise<FolderHandle>;

const directoryPicker = (): DirectoryPicker | undefined => {
  if (typeof window === "undefined") return undefined;
  const picker = (window as Window & { showDirectoryPicker?: unknown }).showDirectoryPicker;
  return typeof picker === "function" ? (picker.bind(window) as DirectoryPicker) : undefined;
};

/** The mirror is offered only where folders can be picked: Chrome and Edge. */
export const mirrorAvailable = (): boolean => directoryPicker() !== undefined;

let mirrorModule: Promise<typeof import("@/mirror")> | undefined;

/** Loads the mirror's code and starts this window's part in it, once. */
function loadMirror(storage: Storage): Promise<typeof import("@/mirror")> {
  if (!mirrorModule) {
    const loading = import("@/mirror").then((mirror) => {
      mirror.startMirrorRunner({
        storage,
        appVersion: __APP_VERSION__,
        onState: (state) => set({ mirrorRuntime: state }),
        onStatusChanged: () => void refreshBackup(storage),
      });
      return mirror;
    });
    mirrorModule = loading;
    loading.catch((error: unknown) => {
      console.error("The mirror could not be started", error);
      if (mirrorModule === loading) mirrorModule = undefined;
    });
  }
  return mirrorModule;
}

const isAbort = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  (error as { readonly name?: unknown }).name === "AbortError";

/**
 * Links a folder for the mirror (STO-2). Call it straight from a tap or click: the folder
 * picker needs the gesture. The app writes into a "Triya Board" folder inside the one chosen.
 */
export function linkMirrorFolder(): void {
  const picker = directoryPicker();
  if (!picker) return;
  const picking = picker({ id: "triya-mirror", mode: "readwrite", startIn: "documents" });
  void (async () => {
    let handle: FolderHandle;
    try {
      handle = await picking;
    } catch (error) {
      if (isAbort(error)) return;
      console.error("The folder picker failed", error);
      showNotice(
        "error",
        "This browser did not allow access to a folder, so there is no mirror. Everything else works as before.",
      );
      return;
    }
    try {
      const storage = await openStorage();
      const link: MirrorLink = {
        id: crypto.randomUUID(),
        handle,
        folderName: handle.name,
        linkedAt: Date.now(),
      };
      await storage.settings.set("mirror", link);
      await storage.settings.set("mirrorStatus", {
        linkId: link.id,
        lastWriteAt: null,
        problem: null,
      });
      await refreshBackup(storage);
      (await loadMirror(storage)).kickMirror();
      showNotice(
        "info",
        `Linked “${handle.name}”. A copy of everything is being written to the “Triya Board” folder in it, and kept up to date.`,
      );
    } catch (error) {
      console.error("The folder could not be linked", error);
      showNotice("error", "The folder could not be linked. Try again.");
    }
  })();
}

/** Stops mirroring. The folder and everything in it are left as they are. */
export async function unlinkMirrorFolder(): Promise<void> {
  try {
    const storage = await openStorage();
    await storage.settings.set("mirror", null);
    await storage.settings.set("mirrorStatus", null);
    // A run that is under way stops between files.
    if (mirrorModule) (await mirrorModule).kickMirror();
    await refreshBackup(storage);
    showNotice("info", "The folder is no longer mirrored. Everything in it was left as it is.");
  } catch (error) {
    console.error("The folder could not be unlinked", error);
    showNotice("error", "The folder could not be unlinked. Try again.");
  }
}

/**
 * Asks the browser for access to the linked folder again, after a restart took it away. Call it
 * straight from a tap or click: the question needs the gesture.
 */
export function resumeMirror(): void {
  const link = useBackup.getState().mirrorLink;
  if (!link) return;
  const handle = link.handle as FolderHandle;
  const asking =
    typeof handle.requestPermission === "function"
      ? handle.requestPermission({ mode: "readwrite" })
      : Promise.resolve("granted" as const);
  void (async () => {
    try {
      const answer = await asking;
      if (answer !== "granted") {
        showNotice("error", "Access to the folder was not given. The mirror stays paused.");
        return;
      }
      const storage = await openStorage();
      (await loadMirror(storage)).kickMirror();
    } catch (error) {
      console.error("Access to the folder could not be asked for", error);
      showNotice("error", "Access to the folder could not be asked for. Link it again.");
    }
  })();
}

/**
 * Imports a folder in the open format, such as a mirror (EXP-3, STO-2). Call it straight from a
 * tap or click: the folder picker needs the gesture.
 */
export function readImportFolder(): void {
  const picker = directoryPicker();
  if (!picker) return;
  const picking = picker({ id: "triya-import", mode: "read" });
  set({ dialog: undefined });
  void (async () => {
    let folder: FolderHandle;
    try {
      folder = await picking;
    } catch (error) {
      if (!isAbort(error)) console.error("The folder picker failed", error);
      return;
    }
    try {
      const format = await import("@/format");
      const imported = await format.readExportFolder(
        folder as unknown as import("@/format").ReadableDirectory,
      );
      set({
        dialog: {
          kind: "import-preview",
          fileName: folder.name,
          imported,
          summary: summariseImport(imported),
        },
      });
    } catch (error) {
      if (!(error instanceof ImportError)) console.error("The folder could not be read", error);
      set({
        dialog: {
          kind: "import-error",
          message:
            error instanceof ImportError
              ? error.message
              : "The folder could not be read. Nothing was imported.",
        },
      });
    }
  })();
}

export function openBackupDialog(): void {
  set({ dialog: { kind: "backup" } });
}

export function closeBackupDialog(): void {
  set({ dialog: undefined });
}

/** "Later": the reminder goes, and comes back in a day if there is still no backup. */
export async function putReminderOff(): Promise<void> {
  // Stored first, then hidden: a reload straight after "Later" must not bring it back.
  try {
    await (await openStorage()).backup.dismissReminder();
  } catch (error) {
    console.error("The reminder could not be put off", error);
  }
  set({ reminder: false });
}

const offset = () => new Date().getTimezoneOffset();

/**
 * Exports one scope as a zip (EXP-2). Call it straight from a tap or click: the save picker
 * needs the gesture. A full export is a backup (STO-3); a partial one is not.
 */
export function startExport(scope: ExportScope, subject = ""): void {
  if (useBackup.getState().progress) return;
  const fileName = exportFileName(scope.kind, subject, Date.now(), offset());
  const label = scope.kind === "all" ? "Backing up everything" : `Exporting ${subject}`;
  set({ reminder: false, dialog: undefined });
  // Asked first, while the tap still counts as one.
  const choosing = chooseSaveTarget(fileName);
  void (async () => {
    const target = await choosing.catch((error: unknown) => {
      console.error("The save picker failed", error);
      showNotice("error", "The file could not be created. Nothing was exported.");
      return null;
    });
    if (!target) return;
    set({ progress: { label, done: 0, total: 0 } });
    try {
      const [storage, format] = await Promise.all([openStorage(), import("@/format")]);
      const outcome = await format.writeExport(
        format.storageSource(storage),
        scope,
        format.createZipWriter(target.sink),
        {
          appVersion: __APP_VERSION__,
          onProgress: (done, total) => set({ progress: { label, done, total } }),
        },
      );
      if (scope.kind === "all") await storage.backup.recordFullBackup(outcome.startedAt);
      const what = scope.kind === "all" ? "Everything was backed up." : `${subject} was exported.`;
      showNotice("info", `${what} ${target.where}`);
      await refreshBackup(storage);
    } catch (error) {
      console.error("The export failed", error);
      await target.abort().catch(() => undefined);
      showNotice("error", "The export did not finish. Nothing was written. Try again.");
    } finally {
      set({ progress: undefined });
    }
  })();
}

/** Reads a zip the user picked and shows what it holds, or why it cannot be imported (EXP-3). */
export async function readImportFile(file: File): Promise<void> {
  set({ dialog: undefined });
  try {
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      throw new ImportError("This file is too large to import.");
    }
    const [bytes, format] = await Promise.all([file.arrayBuffer(), import("@/format")]);
    const imported = format.readExportZip(new Uint8Array(bytes));
    set({
      dialog: {
        kind: "import-preview",
        fileName: file.name,
        imported,
        summary: summariseImport(imported),
      },
    });
  } catch (error) {
    if (!(error instanceof ImportError)) console.error("The zip could not be read", error);
    set({
      dialog: {
        kind: "import-error",
        message:
          error instanceof ImportError
            ? error.message
            : "The file could not be read. Nothing was imported.",
      },
    });
  }
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** Imports what the preview showed, as copies. */
export async function confirmImport(): Promise<void> {
  const { dialog, importing } = useBackup.getState();
  if (dialog?.kind !== "import-preview" || importing) return;
  set({ importing: true });
  try {
    const storage = await openStorage();
    const result = await storage.imports.importExport(dialog.imported);
    set({ dialog: undefined });
    showNotice(
      "info",
      `Imported ${plural(result.boards, "board")} as a copy, into ${result.projectNames.join(", ")}.${
        result.libraryItems > 0
          ? ` Added ${plural(result.libraryItems, "item")} to My library.`
          : ""
      }`,
    );
    window.dispatchEvent(new Event(BOARDS_CHANGED_EVENT));
    await refreshBackup(storage);
  } catch (error) {
    console.error("The import failed", error);
    set({
      dialog: { kind: "import-error", message: "The import did not work. Nothing was imported." },
    });
  } finally {
    set({ importing: false });
  }
}
