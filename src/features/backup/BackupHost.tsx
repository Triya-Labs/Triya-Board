import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { ageInWords, backupSentence, storageSentence } from "@/core/backup";
import { STORAGE_STATUS_REFRESH_MS } from "@/core/limits";
import type { MirrorState } from "@/core/mirror";
import { describeMirrorProblem } from "@/core/mirror";
import type { Storage } from "@/storage";
import { Dialog } from "@/ui/Dialog";
import { isInstalled, isIpad } from "@/ui/device";
import { Icon } from "@/ui/icons";
import { Menu } from "@/ui/kit/Menu";
import { closeStorageFull, useStorageFull } from "@/ui/storageFullStore";
import {
  closeBackupDialog,
  confirmImport,
  linkMirrorFolder,
  mirrorAvailable,
  putReminderOff,
  readImportFile,
  readImportFolder,
  refreshBackup,
  resumeMirror,
  startExport,
  unlinkMirrorFolder,
  useBackup,
} from "./store";

export interface BackupHostProps {
  /** Storage, once it is open. Until then the status is not read. */
  readonly storage: Storage | undefined;
  /** Changes whenever something was saved, so the status is read again. */
  readonly refreshKey?: unknown;
  /** The board on screen, offered as "Export this board". */
  readonly board?: { readonly id: string; readonly name: string };
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

let dateFormat: Intl.DateTimeFormat | undefined;
const formatDate = (time: number) => {
  dateFormat ??= new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
  return dateFormat.format(time);
};

const SCOPE_WORDS = {
  all: "Everything",
  project: "One project",
  folder: "One folder",
  board: "One board",
} as const;

/**
 * The backup tools' dialogs and reminder (STO-3, STO-5, EXP-2, EXP-3), one per screen. It reads
 * the status when the screen opens, after each save, every minute, and when the window comes
 * back into view.
 */
export function BackupHost({ storage, refreshKey, board }: BackupHostProps) {
  const [, navigate] = useLocation();
  const dialog = useBackup((state) => state.dialog);
  const progress = useBackup((state) => state.progress);
  const reminder = useBackup((state) => state.reminder);
  const importing = useBackup((state) => state.importing);
  const report = useBackup((state) => state.report);
  const reading = useBackup((state) => state.reading);
  const mirror = useBackup((state) => state.mirror);
  const mirrorProgress = useBackup((state) => state.mirrorRuntime?.progress ?? null);
  const storageFull = useStorageFull((state) => state.message);
  const picker = useRef<HTMLInputElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new save count means "read again"
  useEffect(() => {
    if (!storage) return;
    void refreshBackup(storage);
  }, [storage, refreshKey]);

  useEffect(() => {
    if (!storage) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void refreshBackup(storage);
    };
    const timer = window.setInterval(refresh, STORAGE_STATUS_REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [storage]);

  const pickZip = () => picker.current?.click();
  const now = Date.now();
  const ipad = isIpad();
  const canMirror = mirrorAvailable();

  return (
    <>
      <input
        ref={picker}
        type="file"
        accept=".zip,application/zip"
        hidden
        data-testid="import-input"
        aria-label="Import a Triya Board zip"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readImportFile(file);
        }}
      />

      {dialog?.kind === "backup" ? (
        <Dialog
          heading="Backup and mirror"
          testId="backup-dialog"
          onSubmit={() => startExport({ kind: "all" })}
          onCancel={closeBackupDialog}
        >
          <section className="tb-backup__summary" aria-label="Summary">
            <p className="tb-backup__saved">
              Every change is saved in this browser as you work. A backup is your copy elsewhere.
            </p>
            <p data-testid="backup-dialog-status">
              {report ? backupSentence(report.status, now) : "Reading the backup status…"}
            </p>
            <div className="tb-backup__storage" data-testid="backup-dialog-storage">
              <p>Storage: {reading ? storageSentence(reading) : "being read…"}</p>
              {reading?.level === "warning" ? (
                <p className="tb-backup__warning" data-testid="storage-warning">
                  Storage is filling up. Empty the Trash, then export and delete boards you no
                  longer need.
                </p>
              ) : null}
              {reading?.level === "critical" ? (
                <p className="tb-backup__warning" data-testid="storage-warning">
                  Storage is almost full. New revisions and PDF inserts are paused until there is
                  room. Empty the Trash first.
                </p>
              ) : null}
            </div>
            <p className="tb-backup__note">
              The backup ZIP holds everything on this device: projects, boards, revisions and their
              PDFs, in an open format. Keep it on another drive or in a cloud folder.
            </p>
            {board ? (
              <button
                type="button"
                className="tb-button tb-button--quiet tb-backup__board"
                data-testid="export-board"
                onClick={() => startExport({ kind: "board", boardId: board.id }, board.name)}
              >
                <Icon name="export" />
                Export this board only
              </button>
            ) : null}
          </section>
          {canMirror ? <MirrorSection mirror={mirror} progress={mirrorProgress} /> : null}
          <div className="tb-dialog__actions tb-backup__actions">
            <ImportMenu canFolder={canMirror} onZip={pickZip} />
            <button
              type="button"
              className="tb-button tb-button--quiet"
              data-testid="backup-dialog-close"
              onClick={closeBackupDialog}
            >
              Close
            </button>
            <button
              type="submit"
              className="tb-button tb-button--primary"
              data-testid="backup-everything"
            >
              <Icon name="download" />
              Download backup ZIP
            </button>
          </div>
        </Dialog>
      ) : null}

      {dialog?.kind === "import-preview" ? (
        <Dialog
          heading="Import a copy"
          testId="import-dialog"
          onSubmit={() => void confirmImport()}
          onCancel={closeBackupDialog}
        >
          <p>
            “{dialog.fileName}”
            {dialog.imported.writtenAt === null
              ? ""
              : `, written ${formatDate(dialog.imported.writtenAt)}`}
            .
          </p>
          <p data-testid="import-summary">
            {SCOPE_WORDS[dialog.imported.scope]}: {plural(dialog.summary.projects, "project")},{" "}
            {plural(dialog.summary.folders, "folder")}, {plural(dialog.summary.boards, "board")} and{" "}
            {plural(dialog.summary.revisions, "revision")}.
            {dialog.summary.libraryItems > 0
              ? ` Its library of ${plural(dialog.summary.libraryItems, "item")} joins My library; items already there are skipped.`
              : ""}
          </p>
          <ul className="tb-backup__projects" data-testid="import-projects">
            {dialog.imported.projects.map((project) => (
              <li key={project.name}>
                {project.name}: {plural(project.boards.length, "board")}
              </li>
            ))}
          </ul>
          <p className="tb-backup__note">
            Everything is added as a copy, with new names where needed. Nothing on this device is
            replaced, changed or merged. Nothing is written until you press Import.
          </p>
          <div className="tb-dialog__actions">
            <button
              type="button"
              className="tb-button tb-button--quiet"
              data-testid="import-cancel"
              onClick={closeBackupDialog}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="tb-button tb-button--primary"
              data-testid="import-confirm"
              disabled={importing}
            >
              {importing ? "Importing…" : "Import as a copy"}
            </button>
          </div>
        </Dialog>
      ) : null}

      {dialog?.kind === "import-error" ? (
        <Dialog
          heading="This cannot be imported"
          testId="import-error"
          onSubmit={closeBackupDialog}
          onCancel={closeBackupDialog}
        >
          <p data-testid="import-error-text">{dialog.message}</p>
          <div className="tb-dialog__actions">
            <button type="submit" className="tb-button tb-button--primary">
              Close
            </button>
          </div>
        </Dialog>
      ) : null}

      {storageFull !== null ? (
        <Dialog
          heading="Storage is almost full"
          testId="storage-full-dialog"
          onSubmit={() => {
            closeStorageFull();
            navigate("/trash");
          }}
          onCancel={closeStorageFull}
        >
          <p data-testid="storage-full-text">{storageFull}</p>
          <div className="tb-backup__remedies">
            <button
              type="submit"
              className="tb-button tb-button--primary"
              data-testid="storage-full-empty-trash"
            >
              Empty Trash
            </button>
            <button
              type="button"
              className="tb-button"
              data-testid="storage-full-export"
              onClick={() => {
                closeStorageFull();
                startExport({ kind: "all" });
              }}
            >
              Back up everything
            </button>
            <button
              type="button"
              className="tb-button tb-button--quiet"
              data-testid="storage-full-close"
              onClick={closeStorageFull}
            >
              Close
            </button>
          </div>
        </Dialog>
      ) : null}

      {reminder && report?.status.kind === "changes" ? (
        <BackupReminder age={ageInWords(now - report.status.changedSince)} ipad={ipad} />
      ) : null}

      {progress ? (
        <div className="tb-backup-progress" role="status" data-testid="export-progress">
          {progress.label}…
          {progress.total > 0 ? ` ${progress.done} of ${plural(progress.total, "board")}` : ""}
        </div>
      ) : null}
    </>
  );
}

/**
 * "Import backup" (UI-17, EXP-3): one menu with a ZIP file and, where folders can be picked, a
 * folder such as a mirror. Either is shown as a summary before anything is written.
 */
function ImportMenu({
  canFolder,
  onZip,
}: {
  readonly canFolder: boolean;
  readonly onZip: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        ref={button}
        type="button"
        className="tb-button tb-backup__import"
        data-testid="import-backup"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((shown) => !shown)}
      >
        <Icon name="import" />
        Import backup
        <Icon name="chevron" />
      </button>
      {open ? (
        <Menu
          anchor={button}
          label="Import backup"
          testId="import-menu"
          onClose={() => setOpen(false)}
          groups={[
            {
              items: [
                { id: "import-zip", label: "ZIP file…", icon: "import", onSelect: onZip },
                ...(canFolder
                  ? [
                      {
                        id: "import-folder",
                        label: "Folder…",
                        icon: "folder-open" as const,
                        onSelect: readImportFolder,
                      },
                    ]
                  : []),
              ],
            },
          ]}
        />
      ) : null}
    </>
  );
}

/**
 * The folder mirror in the backup dialog (STO-2): link a folder, see when it was last written
 * and what went wrong, resume, link again, unlink. Only where folders can be picked.
 */
function MirrorSection({
  mirror,
  progress,
}: {
  readonly mirror: MirrorState;
  readonly progress: { readonly done: number; readonly total: number } | null;
}) {
  const lastWritten = (time: number | null) =>
    time === null ? "Nothing has been written yet." : `Last written ${formatDate(time)}.`;
  const unlink = (
    <button
      type="button"
      className="tb-button tb-button--quiet"
      data-testid="mirror-unlink"
      onClick={() => void unlinkMirrorFolder()}
    >
      Unlink
    </button>
  );
  return (
    <section className="tb-backup__mirror" data-testid="mirror-section" data-mirror={mirror.kind}>
      <h3 className="tb-backup__mirror-heading">Folder mirror</h3>
      {mirror.kind === "off" ? (
        <>
          <p className="tb-backup__note">
            Keep an up-to-date copy of everything in a folder on this computer, such as one your
            cloud drive syncs. It is written in the same open format as a backup, after every
            change. Triya Board never reads it back.
          </p>
          <div className="tb-backup__mirror-actions">
            <button
              type="button"
              className="tb-button"
              data-testid="mirror-link"
              onClick={linkMirrorFolder}
            >
              Link a folder…
            </button>
          </div>
        </>
      ) : (
        <>
          <p data-testid="mirror-text">
            Mirroring to the “Triya Board” folder in “{mirror.folderName}”.{" "}
            {progress
              ? `Writing everything: ${progress.done} of ${progress.total} files.`
              : lastWritten(mirror.lastWriteAt)}
          </p>
          {mirror.kind === "current" ? null : (
            <p className="tb-backup__warning" data-testid="mirror-problem">
              {describeMirrorProblem(mirror.kind === "paused" ? "paused" : mirror.problem)}
            </p>
          )}
          <div className="tb-backup__mirror-actions">
            {unlink}
            {mirror.kind === "current" ? null : (
              // Until the mirror writes again, a ZIP is the way to a copy elsewhere.
              <button
                type="button"
                className="tb-button"
                data-testid="mirror-download-zip"
                onClick={() => startExport({ kind: "all" })}
              >
                Download backup ZIP
              </button>
            )}
            {mirror.kind === "paused" ? (
              <button
                type="button"
                className="tb-button tb-button--primary"
                data-testid="mirror-resume"
                onClick={resumeMirror}
              >
                <Icon name="reconnect" />
                Reconnect
              </button>
            ) : (
              <button
                type="button"
                className={mirror.kind === "problem" ? "tb-button tb-button--primary" : "tb-button"}
                data-testid="mirror-relink"
                onClick={linkMirrorFolder}
              >
                {mirror.kind === "problem" ? "Link a folder again…" : "Choose another folder…"}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/**
 * The reminder (STO-3): a banner on the desktop, and on an iPad a dialog that comes with how to
 * install the app, because Safari may clear the storage of sites that are not installed.
 */
function BackupReminder({ age, ipad }: { readonly age: string; readonly ipad: boolean }) {
  const text = `Your work on this device has not been backed up for ${age}. Browser storage can be cleared; a backup is your copy elsewhere.`;
  const actions = (
    <>
      <button
        type="button"
        className="tb-button tb-button--quiet"
        data-testid="reminder-later"
        onClick={() => void putReminderOff()}
      >
        Later
      </button>
      <button
        type="submit"
        className="tb-button tb-button--primary"
        data-testid="reminder-backup"
        onClick={ipad ? undefined : () => startExport({ kind: "all" })}
      >
        Back up now
      </button>
    </>
  );
  if (!ipad) {
    return (
      <div className="tb-backup-reminder" role="alert" data-testid="backup-reminder">
        <span className="tb-backup-reminder__text">{text}</span>
        <div className="tb-backup-reminder__actions">{actions}</div>
      </div>
    );
  }
  return (
    <Dialog
      heading="Back up your work"
      testId="backup-reminder"
      onSubmit={() => startExport({ kind: "all" })}
      onCancel={() => void putReminderOff()}
    >
      <p>{text}</p>
      {isInstalled() ? null : (
        <p className="tb-backup__install" data-testid="install-guidance">
          Install Triya Board on this iPad as well: in Safari, tap the Share button, then “Add to
          Home Screen”. Safari can clear the storage of websites that are not installed when they
          have not been used for a while; an installed app keeps it.
        </p>
      )}
      <div className="tb-dialog__actions">{actions}</div>
    </Dialog>
  );
}
