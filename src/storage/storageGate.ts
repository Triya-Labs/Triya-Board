import type { StorageReading } from "@/core/backup";
import { readStorageLevel, storageFullMessage } from "@/core/backup";

/**
 * The storage meter and the gate heavy writes pass before they start (STO-5, ARCHITECTURE §5.6):
 * issuing a revision, and inserting PDF pages. At the critical level they are refused with a
 * message whose first remedy is emptying the Trash.
 *
 * Draft edits, exports and backups never ask: they always keep working. When the browser gives
 * no estimate, nothing is refused.
 */
export type GatedWrite = "revision" | "pdf-insert";

export type GateAnswer =
  | { readonly allowed: true }
  /** `message` says why not and what to do about it, in words for the user. */
  | { readonly allowed: false; readonly message: string; readonly reading: StorageReading };

/**
 * How full storage is now. Read afresh every time: the quota Safari reports changes over time,
 * so it is never kept.
 */
export async function readStorage(): Promise<StorageReading> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate || typeof estimate.usage !== "number") return readStorageLevel(null);
    return readStorageLevel({ usage: estimate.usage, quota: estimate.quota });
  } catch {
    return readStorageLevel(null);
  }
}

const WHAT: Record<GatedWrite, string> = {
  revision: "issuing new revisions",
  "pdf-insert": "inserting PDF pages",
};

export async function storageGate(write: GatedWrite): Promise<GateAnswer> {
  const reading = await readStorage();
  if (reading.level !== "critical") return { allowed: true };
  return { allowed: false, message: storageFullMessage(reading, WHAT[write]), reading };
}
