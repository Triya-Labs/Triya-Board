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
