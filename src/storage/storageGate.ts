/**
 * The gate heavy writes pass before they start (STO-5, ARCHITECTURE §5.6): issuing a revision,
 * and from Phase 7 inserting PDF pages. Phase 8 gives it the storage meter's limits; until then
 * it lets everything through, and its callers are already in place.
 *
 * Draft edits, exports and backups never ask: they always keep working.
 */
export type GatedWrite = "revision" | "pdf-insert";

export type GateAnswer =
  | { readonly allowed: true }
  /** `message` says why not and what to do about it, in words for the user. */
  | { readonly allowed: false; readonly message: string };

export async function storageGate(_write: GatedWrite): Promise<GateAnswer> {
  return { allowed: true };
}
