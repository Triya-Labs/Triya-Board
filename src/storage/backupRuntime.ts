import type { BackupRecord } from "@/core/backup";
import { backupStatus, EMPTY_BACKUP_RECORD, reminderDue } from "@/core/backup";
import { UNFILED_PROJECT_ID } from "@/core/model";
import type { TriyaDatabase } from "./generations";
import type { BackupReport, BackupRepository } from "./types";

/**
 * Backup bookkeeping (STO-3, ARCHITECTURE §10.4). It lives in `settings` under `backup`.
 *
 * Every write that changes what an export holds notes the time of the first change after the
 * last backup (`noteChange`, called by the storage layer itself after each such write). If a
 * note is ever lost, the records show the change anyway: the report also looks for anything
 * created, changed, issued or deleted after the last backup. Data written before the app kept
 * this bookkeeping is found the same way.
 */

export interface BackupContext {
  readonly db: TriyaDatabase;
  readonly now: () => number;
}

export interface BackupRuntime extends BackupRepository {
  /** Called after every write that changes what an export holds. */
  noteChange(): Promise<void>;
}

const KEY = "backup";

function asRecord(value: unknown): BackupRecord {
  if (typeof value !== "object" || value === null) return EMPTY_BACKUP_RECORD;
  const record = value as Partial<BackupRecord>;
  const time = (entry: unknown) => (typeof entry === "number" ? entry : null);
  return {
    lastBackupAt: time(record.lastBackupAt),
    changedSince: time(record.changedSince),
    reminderDismissedAt: time(record.reminderDismissedAt),
  };
}

export function createBackupRuntime({ db, now }: BackupContext): BackupRuntime {
  /** Set once this window has noted a change, until it records a backup. */
  let noted = false;

  const read = async () => asRecord((await db.settings.get(KEY))?.value);
  const write = (record: BackupRecord) => db.settings.put({ key: KEY, value: record });

  /** The oldest time a record shows a change after `after`, or null. */
  const oldestChangeAfter = async (after: number): Promise<number | null> => {
    let oldest: number | null = null;
    const see = (time: number | null | undefined) => {
      if (typeof time === "number" && time > after && (oldest === null || time < oldest)) {
        oldest = time;
      }
    };
    const tables = [db.projects, db.folders, db.boards, db.revisions, db.library, db.trash];
    await db.transaction("r", tables, async () => {
      await db.projects.each((project) => {
        // Unfiled is made by the app itself at the first start; it is no one's work.
        if (project.id === UNFILED_PROJECT_ID) return;
        see(project.createdAt);
        see(project.updatedAt);
        see(project.trashedAt);
      });
      await db.folders.each((folder) => {
        see(folder.createdAt);
        see(folder.updatedAt);
        see(folder.trashedAt);
      });
      await db.boards.each((board) => {
        // A board nobody has touched since it was made (the first launch's blank board) is not
        // work yet; the first change to it is.
        if (board.updatedAt > board.createdAt) see(board.updatedAt);
        see(board.trashedAt);
      });
      await db.revisions.each((revision) => {
        see(revision.issuedAt);
        see(revision.trashedAt);
      });
      // The personal library is in every full export (STO-4).
      await db.library.each((item) => {
        see(item.updatedAt);
        see(item.trashedAt);
      });
      await db.trash.each((entry) => see(entry.trashedAt));
    });
    return oldest;
  };

  const report = async (): Promise<BackupReport> => {
    let record = await read();
    if (record.changedSince === null) {
      const oldest = await oldestChangeAfter(record.lastBackupAt ?? Number.NEGATIVE_INFINITY);
      if (oldest !== null) {
        // Kept, so that the age of the oldest change stays put from now on.
        record = await db.transaction("rw", db.settings, async () => {
          const current = await read();
          if (current.changedSince !== null || current.lastBackupAt !== record.lastBackupAt) {
            return current;
          }
          const updated = { ...current, changedSince: oldest };
          await write(updated);
          return updated;
        });
      }
    }
    const status = backupStatus(record, null);
    return { status, record, reminderDue: reminderDue(status, record, now()) };
  };

  return {
    report,

    async noteChange() {
      if (noted) return;
      await db.transaction("rw", db.settings, async () => {
        const record = await read();
        if (record.changedSince === null) await write({ ...record, changedSince: now() });
      });
      noted = true;
    },

    async recordFullBackup(startedAt) {
      await db.transaction("rw", db.settings, async () => {
        const record = await read();
        await write({
          lastBackupAt: startedAt,
          // A change noted while the backup was being read is not in it.
          changedSince:
            record.changedSince !== null && record.changedSince > startedAt
              ? record.changedSince
              : null,
          reminderDismissedAt: null,
        });
      });
      noted = false;
      return report();
    },

    async dismissReminder() {
      await db.transaction("rw", db.settings, async () => {
        await write({ ...(await read()), reminderDismissedAt: now() });
      });
    },
  };
}
