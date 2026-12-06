/**
 * What the storage layer refuses about revisions and about the Trash entries they leave
 * (REV-3 … REV-8). Kept apart from `errors.ts`, which every screen loads: these are only needed
 * where revisions are handled.
 */

/** A revision id that is not in storage, or is in the Trash. */
export class RevisionNotFoundError extends Error {
  readonly revisionId: string;
  constructor(revisionId: string) {
    super(`Revision ${revisionId} does not exist`);
    this.name = "RevisionNotFoundError";
    this.revisionId = revisionId;
  }
}

/** A label the board already has: duplicates on one board are blocked (REV-3). */
export class DuplicateRevisionLabelError extends Error {
  readonly label: string;
  constructor(label: string) {
    super(`This board already has a Rev ${label}`);
    this.name = "DuplicateRevisionLabelError";
    this.label = label;
  }
}

/** A revision without a label, or with a date that is not a calendar date (REV-4). */
export class InvalidRevisionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidRevisionError";
  }
}

/** Only a board's latest revision can be withdrawn (REV-6). */
export class NotLatestRevisionError extends Error {
  constructor() {
    super("Only the latest revision of a board can be withdrawn");
    this.name = "NotLatestRevisionError";
  }
}

/**
 * An item in the Trash that cannot be put back as things stand. `message` says why, in words
 * for the user; the item stays in the Trash.
 */
export class RestoreBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RestoreBlockedError";
  }
}
