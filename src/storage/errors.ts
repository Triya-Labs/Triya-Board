/** A board id that is not in storage, or is in the Trash. */
export class BoardNotFoundError extends Error {
  readonly boardId: string;
  constructor(boardId: string) {
    super(`Board ${boardId} does not exist`);
    this.name = "BoardNotFoundError";
    this.boardId = boardId;
  }
}

/**
 * Stored data could not be brought to the format this version of the app needs. The data of the
 * old format is untouched (STO-7, ARCHITECTURE §5.5).
 */
export class StorageUpgradeError extends Error {
  /** The generation the data is still in. */
  readonly generation: number;
  constructor(generation: number, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "StorageUpgradeError";
    this.generation = generation;
  }
}

/** A project, folder or Trash entry that is not in storage, or is in the Trash. */
export class ItemNotFoundError extends Error {
  readonly kind: string;
  readonly id: string;
  constructor(kind: string, id: string) {
    super(`The ${kind} ${id} does not exist`);
    this.name = "ItemNotFoundError";
    this.kind = kind;
    this.id = id;
  }
}

/** A move that would put a folder inside itself, or into a place that does not exist. */
export class InvalidMoveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidMoveError";
  }
}

/** The built-in Unfiled project cannot be renamed, changed or deleted (ORG-4). */
export class BuiltInProjectError extends Error {
  constructor() {
    super("The Unfiled project is built in and cannot be changed or deleted");
    this.name = "BuiltInProjectError";
  }
}

/**
 * A Trash entry of a kind this version of the app does not know. It is left exactly as it is:
 * neither restored nor removed.
 */
export class UnsupportedTrashKindError extends Error {
  readonly kind: string;
  constructor(kind: string) {
    super(`This version cannot handle a Trash entry of kind "${kind}"`);
    this.name = "UnsupportedTrashKindError";
    this.kind = kind;
  }
}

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
