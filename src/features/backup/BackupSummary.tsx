import { backupSentence, storageSentence } from "@/core/backup";
import { describeMirrorProblem } from "@/core/mirror";
import { Icon } from "@/ui/icons";
import { formatTime } from "./BackupStatus";
import { mirrorAvailable, openBackupDialog, resumeMirror, startExport, useBackup } from "./store";

export interface BackupSummaryProps {
  /** Called when an action here starts, so the popover that holds it can close. */
  readonly onAction?: () => void;
}

/**
 * The backup half of the save and backup popover (UI-17): the backup state, the folder mirror
 * and storage use, each in a sentence, with "Download backup ZIP" and "Backup and mirror…". A
 * mirror that needs permission again offers Reconnect. Saving in this browser is said by the
 * popover itself, apart from this.
 */
export function BackupSummary({ onAction }: BackupSummaryProps) {
  const report = useBackup((state) => state.report);
  const reading = useBackup((state) => state.reading);
  const mirror = useBackup((state) => state.mirror);
  const progress = useBackup((state) => state.mirrorRuntime?.progress ?? null);
  const now = Date.now();
  const then = (action: () => void) => () => {
    // The action first, while the tap still counts as one (the save picker needs it).
    action();
    onAction?.();
  };

  let mirrorText: string | null = null;
  if (mirrorAvailable()) {
    switch (mirror.kind) {
      case "off":
        mirrorText = "Folder mirror is off.";
        break;
      case "current":
        mirrorText = progress
          ? `Mirroring to “${mirror.folderName}”: ${progress.done} of ${progress.total} files.`
          : mirror.lastWriteAt === null
            ? `Mirroring to “${mirror.folderName}”.`
            : `Mirrored to “${mirror.folderName}” at ${formatTime(mirror.lastWriteAt)}.`;
        break;
      case "paused":
        mirrorText = describeMirrorProblem("paused");
        break;
      case "problem":
        mirrorText = describeMirrorProblem(mirror.problem);
        break;
    }
  }

  return (
    <div className="tb-backup-summary" data-testid="backup-summary">
      <p
        className="tb-backup-summary__line"
        data-testid="popover-backup"
        data-state={report?.status.kind ?? "loading"}
      >
        <Icon name="backup" />
        <span>{report ? backupSentence(report.status, now) : "Reading the backup status…"}</span>
      </p>
      {mirrorText !== null ? (
        <p
          className="tb-backup-summary__line"
          data-testid="popover-mirror"
          data-mirror={mirror.kind}
          data-tone={
            mirror.kind === "paused" || mirror.kind === "problem" ? "attention" : undefined
          }
        >
          <Icon name="mirror" />
          <span>{mirrorText}</span>
        </p>
      ) : null}
      <p
        className="tb-backup-summary__line"
        data-testid="popover-storage"
        data-level={reading?.level ?? "unknown"}
        data-tone={
          reading?.level === "warning" || reading?.level === "critical" ? "attention" : undefined
        }
      >
        <Icon name="storage" />
        <span>
          Storage: {reading ? storageSentence(reading) : "being read…"}
          {reading?.level === "critical"
            ? " Almost full: new revisions and PDF inserts are paused. Empty the Trash first."
            : reading?.level === "warning"
              ? " Filling up: empty the Trash, then export and delete boards you no longer need."
              : ""}
        </span>
      </p>
      <div className="tb-backup-summary__actions">
        {mirror.kind === "paused" ? (
          <button
            type="button"
            className="tb-button"
            data-testid="popover-mirror-reconnect"
            onClick={then(resumeMirror)}
          >
            <Icon name="reconnect" />
            Reconnect
          </button>
        ) : null}
        <button
          type="button"
          className="tb-button tb-button--primary"
          data-testid="popover-backup-zip"
          onClick={then(() => startExport({ kind: "all" }))}
        >
          <Icon name="download" />
          Download backup ZIP
        </button>
        <button
          type="button"
          className="tb-button"
          data-testid="popover-backup-dialog"
          onClick={then(openBackupDialog)}
        >
          <Icon name="backup" />
          Backup and mirror…
        </button>
      </div>
    </div>
  );
}
