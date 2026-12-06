import { describeBackup, describeStorage } from "@/core/backup";
import { openBackupDialog, useBackup } from "./store";

export interface BackupStatusProps {
  /** Laid out for the editor's bottom bar rather than the home screen's header. */
  readonly compact?: boolean;
}

/**
 * The backup status and the storage meter beside it (STO-3, STO-5), always on screen. Tapping it
 * opens the backup dialog: back up everything, export, import.
 */
export function BackupStatus({ compact = false }: BackupStatusProps) {
  const report = useBackup((state) => state.report);
  const reading = useBackup((state) => state.reading);
  const status = report?.status;
  const backup = status ? describeBackup(status, Date.now()) : undefined;
  const level = reading?.level ?? "unknown";
  const meter = reading ? describeStorage(reading) : "Storage";
  const shownMeter = reading ? describeStorage(reading, compact) : "Storage";
  const percent = reading?.share === null || reading?.share === undefined ? null : reading.share;
  return (
    <button
      type="button"
      className={compact ? "tb-backup-status tb-backup-status--compact" : "tb-backup-status"}
      data-testid="backup-status"
      data-state={status?.kind ?? "loading"}
      aria-label={`${backup?.short ?? "Backup"}. ${meter}. Backup and storage`}
      onClick={openBackupDialog}
    >
      <span className="tb-backup-status__backup" data-testid="backup-status-text">
        <span className="tb-backup-status__dot" aria-hidden="true" />
        <span className="tb-backup-status__label">
          {(compact ? backup?.compact : backup?.short) ?? "Backup"}
        </span>
      </span>
      <span className="tb-backup-status__meter" data-testid="storage-meter" data-level={level}>
        {percent !== null ? (
          <span className="tb-backup-status__bar" aria-hidden="true">
            <span style={{ width: `${Math.min(100, Math.round(percent * 100))}%` }} />
          </span>
        ) : null}
        <span className="tb-backup-status__meter-text">{shownMeter}</span>
      </span>
    </button>
  );
}
