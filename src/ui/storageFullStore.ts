import { create } from "zustand";

/**
 * The refusal of a heavy write when storage is critical (STO-5). Whatever is refused says so
 * here; the backup tools show it with its remedies, "Empty Trash" first.
 */
interface StorageFullState {
  readonly message: string | null;
}

export const useStorageFull = create<StorageFullState>(() => ({ message: null }));

export function showStorageFull(message: string): void {
  useStorageFull.setState({ message });
}

export function closeStorageFull(): void {
  useStorageFull.setState({ message: null });
}
