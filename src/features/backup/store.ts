import { create } from "zustand";
import type { StorageReading } from "@/core/backup";
import type { ExportScope, ImportedExport, ImportSummary } from "@/core/dataFormat";
import { exportFileName, ImportError, summariseImport } from "@/core/dataFormat";
import { MAX_IMPORT_FILE_BYTES } from "@/core/limits";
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
}

export const useBackup = create<BackupState>(() => ({
  reminder: false,
  reminderSeen: false,
  importing: false,
}));

const set = (changes: Partial<BackupState>) => useBackup.setState(changes);

/** Reads the backup status and the storage estimate again. */
export async function refreshBackup(storage?: Storage): Promise<void> {
  try {
    const opened = storage ?? (await openStorage());
    const [report, reading] = await Promise.all([opened.backup.report(), readStorage()]);
    const { reminderSeen, reminder } = useBackup.getState();
    set({
      report,
      reading,
      reminder: reminder || (report.reminderDue && !reminderSeen),
      reminderSeen: reminderSeen || report.reminderDue,
    });
  } catch (error) {
    console.error("The backup status could not be read", error);
  }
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
      `Imported ${plural(result.boards, "board")} as a copy, into ${result.projectNames.join(", ")}.`,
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
