/**
 * Whether some window has the board open for editing right now: whether its Web Lock is held
 * (STO-6). Without Web Locks nobody can tell, and the answer is no.
 *
 * The Trash asks before it puts a replaced draft back (REV-8): an editing window would save what
 * it shows over the restored draft a moment later.
 */
export async function isBoardBeingEdited(
  boardId: string,
  locks: Pick<LockManager, "query"> | undefined = typeof navigator !== "undefined"
    ? navigator.locks
    : undefined,
): Promise<boolean> {
  if (!locks) return false;
  // The name `openBoardLock` uses. It is written out here so that this module, which only the
  // Trash loads, does not pull the lock out of the app shell; a unit test holds the two together.
  const name = `triya-board:${boardId}`;
  const { held } = await locks.query();
  return (held ?? []).some((lock) => lock.name === name);
}
