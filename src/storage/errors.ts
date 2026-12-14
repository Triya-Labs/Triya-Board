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

/**
 * A folder of that name is already in the place (REDESIGN.md §6.3): names in one place are kept
 * apart without regard to case, as a file system does. Folders that were there before this rule
 * keep their names.
 */
export class NameTakenError extends Error {
  readonly folderName: string;
  constructor(folderName: string) {
    super(`There is already a folder called “${folderName}” there.`);
    this.name = "NameTakenError";
    this.folderName = folderName;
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
