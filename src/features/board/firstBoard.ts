import { hasLaunchedBefore } from "@/storage";

let chosen: string | undefined;

/**
 * On a first launch, the id of the blank board the app opens straight away (HOME-3); otherwise
 * undefined. The id is chosen here, before the database is open, so the canvas does not have to
 * wait for it (PERF-1). The board itself is created by the editor that opens it.
 */
export function firstLaunchBoardId(): string | undefined {
  if (hasLaunchedBefore()) return undefined;
  chosen ??= crypto.randomUUID();
  return chosen;
}

/** True while `id` is the first-launch board and it has not been created yet. */
export function isFirstLaunchBoard(id: string): boolean {
  return id === chosen && !hasLaunchedBefore();
}
