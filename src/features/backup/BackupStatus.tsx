import { describeBackup, describeStorage } from "@/core/backup";
import { MIRROR_CATCH_UP_MS } from "@/core/limits";
import { openBackupDialog, resumeMirror, useBackup } from "./store";

export interface BackupStatusProps {
  /** Laid out for the editor's bottom bar rather than the home screen's header. */
  readonly compact?: boolean;
  /**
   * Test id of the control, and the prefix of its parts' ids. The one in the bottom bar or the
   * home screen's header is `backup-status`; a second one on screen needs another.
   */
  readonly testId?: string;
}

let timeFormat: Intl.DateTimeFormat | undefined;
/** A time today as "10:42". */
export const formatTime = (time: number) => {
  timeFormat ??= new Intl.DateTimeFormat("en", { timeStyle: "short" });
  return timeFormat.format(time);
};

/**
 * The backup status and the storage meter beside it (STO-3, STO-5), always on screen. Tapping it
 * opens the backup dialog: back up everything, export, import, the folder mirror. While the
 * mirror is paused for want of permission, a tap gives it (STO-2).
 */
export function BackupStatus({ compact = false, testId = "backup-status" }: BackupStatusProps) {
  const report = useBackup((state) => state.report);
  const reading = useBackup((state) => state.reading);
  const mirror = useBackup((state) => state.mirror);
  const runtime = useBackup((state) => state.mirrorRuntime);
  const status = report?.status;
  const now = Date.now();
  const backup = status ? describeBackup(status, now) : undefined;
  const level = reading?.level ?? "unknown";
  const meter = reading ? describeStorage(reading) : "Storage";
  const shownMeter = reading ? describeStorage(reading, compact) : "Storage";
  const percent = reading?.share === null || reading?.share === undefined ? null : reading.share;

  let label = (compact ? backup?.compact : backup?.short) ?? "Backup";
  let spoken = backup?.short ?? "Backup";
  if (mirror.kind === "paused") {
    label = compact ? "Mirror paused" : "Mirror paused — click to resume";
    spoken = "Mirror paused — click to resume";
  } else if (mirror.kind === "problem") {
    label = "Mirror problem";
    spoken = "Mirror problem";
  } else if (mirror.kind === "current") {
    if (runtime?.progress) {
      label = `Mirroring ${runtime.progress.done} of ${runtime.progress.total}`;
      spoken = `Writing the mirror: ${runtime.progress.done} of ${runtime.progress.total} files`;
    } else if (status?.kind === "changes" && now - status.changedSince < MIRROR_CATCH_UP_MS) {
      label = "Mirroring…";
      spoken = "Changes are being written to the mirror";
    } else if (status?.kind === "backed-up" && mirror.lastWriteAt !== null) {
      label = compact ? "Mirrored" : `Mirrored ${formatTime(mirror.lastWriteAt)}`;
      spoken = `Backed up, mirrored at ${formatTime(mirror.lastWriteAt)}`;
    }
  }

  return (
    <button
      type="button"
      className={compact ? "tb-backup-status tb-backup-status--compact" : "tb-backup-status"}
      data-testid={testId}
      data-state={status?.kind ?? "loading"}
      data-mirror={mirror.kind}
      data-mirror-role={runtime?.role ?? "none"}
      data-mirror-runs={runtime?.runs ?? 0}
      aria-label={`${spoken}. ${meter}. Backup and storage`}
      onClick={mirror.kind === "paused" ? resumeMirror : openBackupDialog}
    >
      <span className="tb-backup-status__backup" data-testid={`${testId}-text`}>
        <span className="tb-backup-status__dot" aria-hidden="true" />
        <span className="tb-backup-status__label">{label}</span>
      </span>
      <span
        className="tb-backup-status__meter"
        data-testid={testId === "backup-status" ? "storage-meter" : `${testId}-meter`}
        data-level={level}
      >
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
