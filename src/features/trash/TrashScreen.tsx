import "./TrashScreen.css";
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { TRASH_RETENTION_DAYS } from "@/core/limits";
import type { TrashRecord } from "@/core/model";
import { daysLeft, isUnderstoodKind, kindName } from "@/core/trash";
import type { Storage } from "@/storage";
import { openStorage, RestoreBlockedError } from "@/storage";
import { isBoardBeingEdited } from "@/storage/boardInUse";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import type { IconName } from "@/ui/icons";
import { Icon } from "@/ui/icons";
import { EmptyState } from "@/ui/kit/EmptyState";
import { showNotice } from "@/ui/noticeStore";
import { StorageProblem } from "@/ui/StorageProblem";
import { startup } from "@/ui/startupSignal";

type Listing =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly error: unknown }
  | { readonly status: "ready"; readonly storage: Storage; readonly entries: TrashRecord[] };

let dateFormat: Intl.DateTimeFormat | undefined;
function formatDate(time: number): string {
  dateFormat ??= new Intl.DateTimeFormat("en", { dateStyle: "medium" });
  return dateFormat.format(time);
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** What went to the Trash with an entry, beyond the item itself. */
function contents(entry: TrashRecord): string | null {
  if (entry.kind !== "folder" && entry.kind !== "project") return null;
  const boards = entry.members.boardIds.length;
  const folders = entry.members.folderIds.length - (entry.kind === "folder" ? 1 : 0);
  return `with ${plural(boards, "board")} and ${plural(folders, "folder")}`;
}

const KIND_ICONS: Record<string, IconName> = {
  project: "project",
  folder: "folder",
  board: "board",
  draft: "draft",
  revision: "revision",
  libraryItem: "sheets",
};

/** How many names "Empty Trash" lists before it says how many more there are. */
const NAMES_LISTED = 5;

/** What "Empty Trash" removes, in words: the first few names, then how many more. */
function whatGoes(entries: readonly TrashRecord[]): string {
  const names = entries.slice(0, NAMES_LISTED).map((entry) => `“${entry.label}”`);
  const more = entries.length - names.length;
  if (more > 0) return `${names.join(", ")} and ${plural(more, "more item")}`;
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The Trash (TRASH-1, TRASH-2): everything that was deleted in the last 30 days, each with a way
 * back. Things leave for good only through "Empty Trash" here, or when their 30 days are over.
 *
 * An entry of a kind this version does not know is listed like the others, without a Restore
 * button, and is never removed by this version.
 */
export function TrashScreen() {
  const [listing, setListing] = useState<Listing>({ status: "loading" });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const storage = await openStorage();
      setListing({ status: "ready", storage, entries: await storage.trash.list() });
    } catch (error) {
      console.error("The Trash could not be read", error);
      setListing({ status: "failed", error });
    }
  }, []);

  useEffect(() => {
    document.title = "Trash · Triya Board";
    void load().then(() => startup.markSettled());
    return () => {
      document.title = "Triya Board";
    };
  }, [load]);

  if (listing.status === "loading") return <main className="tb-trash" aria-busy="true" />;
  if (listing.status === "failed") return <StorageProblem error={listing.error} />;

  const { storage, entries } = listing;
  const now = Date.now();
  const removable = entries.filter((entry) => isUnderstoodKind(entry.kind));

  const restore = async (entry: TrashRecord) => {
    setBusy(true);
    try {
      // A replaced draft goes back onto its board (REV-8). A window that is editing the board
      // would save what it shows over it a moment later, so that window is closed first.
      if (entry.kind === "draft" && (await isBoardBeingEdited(entry.targetId))) {
        showNotice(
          "error",
          `“${entry.label}” cannot be restored while its board is open in another window. Close the board there, then restore.`,
        );
        setBusy(false);
        return;
      }
      const result = await storage.trash.restore(entry.id);
      showNotice(
        "info",
        result.movedToUnfiled
          ? `“${entry.label}” was restored to Unfiled, because the place it was in no longer exists.`
          : `“${entry.label}” was restored.`,
      );
    } catch (error) {
      if (error instanceof RestoreBlockedError) {
        // The error says why, in words for the user (REV-6).
        showNotice("error", `“${entry.label}” cannot be restored. ${error.message}`);
      } else {
        console.error("The item could not be restored", error);
        showNotice("error", `“${entry.label}” could not be restored. It is still in the Trash.`);
      }
    }
    await load();
    setBusy(false);
  };

  const empty = async () => {
    setConfirming(false);
    setBusy(true);
    try {
      await storage.trash.empty();
    } catch (error) {
      console.error("The Trash could not be emptied", error);
      showNotice("error", "The Trash could not be emptied. Nothing was removed.");
    }
    await load();
    setBusy(false);
  };

  return (
    <main className="tb-trash" data-testid="trash">
      <header className="tb-trash__header">
        <Link href="/" className="tb-button tb-button--quiet" data-testid="trash-home">
          <Icon name="home" />
          Back to boards
        </Link>
      </header>
      <div className="tb-trash__content">
        <div className="tb-trash__title">
          <h1>
            <Icon name="trash" size={24} />
            Trash
          </h1>
          <button
            type="button"
            className="tb-button tb-button--danger"
            data-testid="empty-trash"
            disabled={busy || removable.length === 0}
            onClick={() => setConfirming(true)}
          >
            Empty Trash
          </button>
        </div>
        <p className="tb-trash__note">
          Deleted items stay here for {TRASH_RETENTION_DAYS} days and can be restored. After that
          they are removed for good.
        </p>

        {entries.length === 0 ? (
          <EmptyState icon="trash" title="The Trash is empty" testId="trash-empty">
            Boards, folders and projects you delete wait here for {TRASH_RETENTION_DAYS} days.
          </EmptyState>
        ) : (
          <ul className="tb-trash__list" data-testid="trash-list">
            {entries.map((entry) => {
              const left = daysLeft(entry, now);
              const inside = contents(entry);
              return (
                <li
                  key={entry.id}
                  className="tb-trash__entry"
                  data-testid="trash-entry"
                  data-kind={entry.kind}
                  data-label={entry.label}
                >
                  <span className="tb-trash__kind" aria-hidden="true">
                    <Icon name={KIND_ICONS[entry.kind] ?? "warning"} />
                  </span>
                  <div className="tb-trash__text">
                    <span className="tb-trash__label">{entry.label}</span>
                    <span className="tb-trash__meta">
                      {kindName(entry.kind)}
                      {inside ? ` ${inside}` : ""} · from {entry.origin.path} · deleted{" "}
                      {formatDate(entry.trashedAt)}
                    </span>
                  </div>
                  <span
                    className="tb-trash__left"
                    data-testid="trash-days-left"
                    data-soon={left <= 3 || undefined}
                  >
                    {left === 0 ? "About to be removed" : `${plural(left, "day")} left`}
                  </span>
                  {isUnderstoodKind(entry.kind) ? (
                    <button
                      type="button"
                      className="tb-button"
                      data-testid="trash-restore"
                      disabled={busy}
                      aria-label={`Restore ${entry.label}`}
                      onClick={() => void restore(entry)}
                    >
                      <Icon name="restore" />
                      Restore
                    </button>
                  ) : (
                    <span className="tb-trash__meta" data-testid="trash-unknown">
                      Needs a newer version to restore
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {confirming ? (
        <ConfirmDialog
          heading="Empty the Trash?"
          confirmLabel="Empty Trash"
          danger
          testId="empty-trash-dialog"
          onConfirm={() => void empty()}
          onCancel={() => setConfirming(false)}
        >
          <p data-testid="empty-trash-text">
            {whatGoes(removable)} will be removed for good, with everything in{" "}
            {removable.length === 1 ? "it" : "them"}. This cannot be undone.
          </p>
        </ConfirmDialog>
      ) : null}
    </main>
  );
}
