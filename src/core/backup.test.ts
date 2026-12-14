import { describe, expect, it } from "vitest";
import type { BackupRecord } from "./backup";
import {
  ageInWords,
  backupSentence,
  backupStatus,
  describeBackup,
  describeStorage,
  EMPTY_BACKUP_RECORD,
  readStorageLevel,
  reminderDue,
  storageFullMessage,
  storageSentence,
} from "./backup";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const record = (changes: Partial<BackupRecord>): BackupRecord => ({
  ...EMPTY_BACKUP_RECORD,
  ...changes,
});

describe("backup status (STO-3)", () => {
  it("is 'never' with no backup and no work, and 'changes' as soon as there is work", () => {
    expect(backupStatus(EMPTY_BACKUP_RECORD, null)).toEqual({ kind: "never" });
    expect(backupStatus(record({ changedSince: 5 }), null)).toEqual({
      kind: "changes",
      lastBackupAt: null,
      changedSince: 5,
    });
  });

  it("is 'backed up' after a backup, and 'changes' again with the oldest change after it", () => {
    expect(backupStatus(record({ lastBackupAt: 10 }), null)).toEqual({
      kind: "backed-up",
      lastBackupAt: 10,
    });
    expect(backupStatus(record({ lastBackupAt: 10, changedSince: 30 }), 20)).toEqual({
      kind: "changes",
      lastBackupAt: 10,
      changedSince: 20,
    });
  });

  it("says how old the oldest change is", () => {
    const now = 10 * DAY;
    expect(describeBackup({ kind: "never" }, now).short).toBe("Never backed up");
    expect(
      describeBackup({ kind: "changes", lastBackupAt: null, changedSince: now - 3 * DAY }, now)
        .short,
    ).toBe("Not backed up · 3 days");
    // The editor's bar is short of room: the age shows there once it is a day or more.
    const changes = (age: number) =>
      describeBackup({ kind: "changes", lastBackupAt: null, changedSince: now - age }, now);
    expect(changes(5 * HOUR).compact).toBe("Not backed up");
    expect(changes(3 * DAY).compact).toBe("Not backed up · 3 days");
    expect(describeBackup({ kind: "backed-up", lastBackupAt: now - HOUR }, now).short).toBe(
      "Backed up",
    );
    expect(ageInWords(10 * 60 * 1000)).toBe("less than an hour");
    expect(ageInWords(HOUR)).toBe("1 hour");
    expect(ageInWords(26 * HOUR)).toBe("1 day");
  });
});

describe("the backup reminder (STO-3)", () => {
  const start = 100 * DAY;
  const changes = (since: number) =>
    ({ kind: "changes", lastBackupAt: null, changedSince: since }) as const;

  it("is due after about seven days of changes with no backup", () => {
    const status = changes(start);
    expect(reminderDue(status, EMPTY_BACKUP_RECORD, start + 7 * DAY - 1)).toBe(false);
    expect(reminderDue(status, EMPTY_BACKUP_RECORD, start + 7 * DAY)).toBe(true);
  });

  it("comes back a day after it was put off, until a backup is made", () => {
    const status = changes(start);
    const now = start + 9 * DAY;
    expect(reminderDue(status, record({ reminderDismissedAt: now - HOUR }), now)).toBe(false);
    expect(reminderDue(status, record({ reminderDismissedAt: now - DAY }), now)).toBe(true);
    expect(reminderDue({ kind: "backed-up", lastBackupAt: now }, EMPTY_BACKUP_RECORD, now)).toBe(
      false,
    );
    expect(reminderDue({ kind: "never" }, EMPTY_BACKUP_RECORD, now)).toBe(false);
  });
});

describe("the storage meter (STO-5)", () => {
  it("warns from 70 % of the quota and is critical from 90 %", () => {
    expect(readStorageLevel({ usage: 69, quota: 100 }).level).toBe("ok");
    expect(readStorageLevel({ usage: 70, quota: 100 }).level).toBe("warning");
    expect(readStorageLevel({ usage: 89.9, quota: 100 }).level).toBe("warning");
    expect(readStorageLevel({ usage: 90, quota: 100 }).level).toBe("critical");
  });

  it("shows usage only, and never blocks, when the browser gives no quota or no estimate", () => {
    const usageOnly = readStorageLevel({ usage: 35_200_000 });
    expect(usageOnly).toMatchObject({ level: "unknown", usage: 35_200_000, share: null });
    expect(describeStorage(usageOnly)).toBe("Storage 35.2 MB used");
    expect(readStorageLevel({ usage: 5, quota: 0 }).level).toBe("unknown");
    expect(readStorageLevel(null).level).toBe("unknown");
    expect(describeStorage(readStorageLevel({ usage: 12, quota: 100 }))).toBe("Storage 12 %");
    expect(describeStorage(readStorageLevel({ usage: 12, quota: 100 }), true)).toBe("12 %");
    expect(describeStorage(usageOnly, true)).toBe("35.2 MB");
  });

  it("names emptying the Trash first, then export", () => {
    const message = storageFullMessage(readStorageLevel({ usage: 93, quota: 100 }), "issuing");
    expect(message).toMatch(/93 % used/);
    expect(message.indexOf("Empty the Trash")).toBeLessThan(message.indexOf("export a backup"));
  });
});

describe("the backup state in a sentence (UI-17)", () => {
  const now = Date.UTC(2026, 11, 14, 12);
  const hour = 60 * 60 * 1000;

  it("says plainly when there is no separate backup", () => {
    const words =
      "No separate backup yet. Save a copy before switching devices or clearing site data.";
    expect(backupSentence({ kind: "never" }, now)).toBe(words);
    expect(
      backupSentence({ kind: "changes", lastBackupAt: null, changedSince: now - hour }, now),
    ).toBe(words);
  });

  it("gives the age of the last backup", () => {
    expect(backupSentence({ kind: "backed-up", lastBackupAt: now - 2 * hour }, now)).toBe(
      "Backed up 2 hours ago.",
    );
    expect(
      backupSentence(
        { kind: "changes", lastBackupAt: now - 3 * 24 * hour, changedSince: now - hour },
        now,
      ),
    ).toBe("Last backed up 3 days ago. Changes since then are only in this browser.");
  });

  it("says how much storage is used, as far as the browser tells", () => {
    expect(storageSentence({ level: "ok", usage: 120e6, quota: 1e9, share: 0.12 })).toBe(
      "12 % of 1.0 GB used.",
    );
    expect(storageSentence({ level: "unknown", usage: 35.2e6, quota: null, share: null })).toBe(
      "35.2 MB used. This browser does not say how much it allows.",
    );
    expect(storageSentence({ level: "unknown", usage: null, quota: null, share: null })).toBe(
      "This browser does not say how much storage is used.",
    );
  });
});
