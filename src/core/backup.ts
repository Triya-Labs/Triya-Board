import {
  BACKUP_REMINDER_AFTER_MS,
  BACKUP_REMINDER_REPEAT_MS,
  STORAGE_CRITICAL_SHARE,
  STORAGE_WARNING_SHARE,
} from "./limits";

/**
 * Backup status and storage meter (STO-3, STO-5, ARCHITECTURE §5.6, §10.4): what the app says
 * about whether work is backed up and how full storage is. Pure; the storage layer keeps the
 * bookkeeping and reads the browser's estimate.
 */

/** The backup bookkeeping kept in `settings` under `backup`. Times in milliseconds. */
export interface BackupRecord {
  /** When the last full backup began to be read, or null if there never was one. */
  readonly lastBackupAt: number | null;
  /** When the oldest change not in a backup was made, or null when none is known. */
  readonly changedSince: number | null;
  /** When the reminder was last put off. */
  readonly reminderDismissedAt: number | null;
}

export const EMPTY_BACKUP_RECORD: BackupRecord = {
  lastBackupAt: null,
  changedSince: null,
  reminderDismissedAt: null,
};

export type BackupStatus =
  /** No backup was ever made, and nothing has been done that one would hold. */
  | { readonly kind: "never" }
  /**
   * Work that is in no backup: changes since the last one, or, when there never was one, since
   * work began. `changedSince` is when the oldest of them was made.
   */
  | {
      readonly kind: "changes";
      readonly lastBackupAt: number | null;
      readonly changedSince: number;
    }
  | { readonly kind: "backed-up"; readonly lastBackupAt: number };

/**
 * The status, from the bookkeeping and from the oldest change the records themselves show after
 * the last backup (`oldestChange`, null when they show none).
 */
export function backupStatus(record: BackupRecord, oldestChange: number | null): BackupStatus {
  const changedSince = earliest(record.changedSince, oldestChange);
  if (changedSince !== null) {
    return { kind: "changes", lastBackupAt: record.lastBackupAt, changedSince };
  }
  if (record.lastBackupAt === null) return { kind: "never" };
  return { kind: "backed-up", lastBackupAt: record.lastBackupAt };
}

function earliest(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

/**
 * Whether the reminder is due (STO-3): changes have gone about a week without a backup, and it
 * was not put off within the last day.
 */
export function reminderDue(status: BackupStatus, record: BackupRecord, now: number): boolean {
  if (status.kind !== "changes") return false;
  if (now - status.changedSince < BACKUP_REMINDER_AFTER_MS) return false;
  return (
    record.reminderDismissedAt === null ||
    now - record.reminderDismissedAt >= BACKUP_REMINDER_REPEAT_MS
  );
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** A stretch of time in words: "less than an hour", "5 hours", "3 days". */
export function ageInWords(ms: number): string {
  if (ms < HOUR_MS) return "less than an hour";
  if (ms < DAY_MS) {
    const hours = Math.floor(ms / HOUR_MS);
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  const days = Math.floor(ms / DAY_MS);
  return `${days} day${days === 1 ? "" : "s"}`;
}

/**
 * The status in a few words for the control, in fewer for the editor's bar (where the age shows
 * once it is a day or more), and in a sentence for the backup dialog.
 */
export function describeBackup(
  status: BackupStatus,
  now: number,
): { short: string; compact: string; long: string } {
  switch (status.kind) {
    case "never":
      return {
        short: "Never backed up",
        compact: "Never backed up",
        long: "Nothing has been backed up yet.",
      };
    case "changes": {
      const age = ageInWords(now - status.changedSince);
      const last =
        status.lastBackupAt === null
          ? "Nothing has been backed up yet."
          : `The last backup was ${ageInWords(now - status.lastBackupAt)} ago.`;
      return {
        short: `Not backed up · ${age}`,
        compact: now - status.changedSince < DAY_MS ? "Not backed up" : `Not backed up · ${age}`,
        long: `Changes not backed up. The oldest is ${age} old. ${last}`,
      };
    }
    case "backed-up":
      return {
        short: "Backed up",
        compact: "Backed up",
        long: `Everything is backed up. The last backup was ${ageInWords(now - status.lastBackupAt)} ago.`,
      };
  }
}

/**
 * The backup state in one calm sentence for the save and backup popover and the backup dialog
 * (UI-17): saving in this browser is said apart from it, so "Saved" and "not backed up" never
 * read as a contradiction.
 */
export function backupSentence(status: BackupStatus, now: number): string {
  if (status.kind === "backed-up") {
    return `Backed up ${ageInWords(now - status.lastBackupAt)} ago.`;
  }
  const last = status.kind === "changes" ? status.lastBackupAt : null;
  if (last === null) {
    return "No separate backup yet. Save a copy before switching devices or clearing site data.";
  }
  return `Last backed up ${ageInWords(now - last)} ago. Changes since then are only in this browser.`;
}

/** Storage use in a sentence (UI-17): "12 % of 2.1 GB used." */
export function storageSentence(reading: StorageReading): string {
  if (reading.share !== null && reading.quota !== null) {
    return `${Math.round(reading.share * 100)} % of ${formatBytes(reading.quota)} used.`;
  }
  if (reading.usage !== null) {
    return `${formatBytes(reading.usage)} used. This browser does not say how much it allows.`;
  }
  return "This browser does not say how much storage is used.";
}

/** What the browser says about storage (`navigator.storage.estimate()`), in bytes. */
export interface StorageEstimateBytes {
  readonly usage: number;
  /** Absent or zero when the browser gives none. */
  readonly quota?: number;
}

export type StorageLevel = "ok" | "warning" | "critical" | "unknown";

export interface StorageReading {
  readonly level: StorageLevel;
  readonly usage: number | null;
  readonly quota: number | null;
  /** Usage as a share of the quota, 0 to 1, or null without a quota. */
  readonly share: number | null;
}

/**
 * How full storage is (STO-5): warning from 70 % of the quota, critical from 90 %. Without an
 * estimate, or without a quota, the level is unknown, and an unknown level never blocks.
 */
export function readStorageLevel(estimate: StorageEstimateBytes | null): StorageReading {
  if (!estimate || !Number.isFinite(estimate.usage)) {
    return { level: "unknown", usage: null, quota: null, share: null };
  }
  const quota = estimate.quota;
  if (quota === undefined || !Number.isFinite(quota) || quota <= 0) {
    return { level: "unknown", usage: estimate.usage, quota: null, share: null };
  }
  const share = estimate.usage / quota;
  const level: StorageLevel =
    share >= STORAGE_CRITICAL_SHARE
      ? "critical"
      : share >= STORAGE_WARNING_SHARE
        ? "warning"
        : "ok";
  return { level, usage: estimate.usage, quota, share };
}

/** Bytes for people: "850 kB", "12.4 MB", "1.2 GB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1000 * 1000) return `${Math.max(1, Math.round(bytes / 1000))} kB`;
  if (bytes < 1000 * 1000 * 1000) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

/** The meter in a few words: "Storage 12 %", or "Storage 35.2 MB used" without a quota. */
export function describeStorage(reading: StorageReading, compact = false): string {
  if (reading.share !== null)
    return `${compact ? "" : "Storage "}${Math.round(reading.share * 100)} %`;
  if (reading.usage !== null)
    return compact ? formatBytes(reading.usage) : `Storage ${formatBytes(reading.usage)} used`;
  return "Storage";
}

/** The message that refuses a heavy write at the critical level (STO-5). */
export function storageFullMessage(reading: StorageReading, what: string): string {
  const used = reading.share === null ? "" : ` (${Math.round(reading.share * 100)} % used)`;
  return `Storage on this device is almost full${used}, so ${what} is paused. Empty the Trash first: deleted items still take space. Then export a backup and delete boards you no longer need. Drawing, exports and backups keep working.`;
}
