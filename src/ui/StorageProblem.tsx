import { StorageUpgradeError } from "@/storage";

/**
 * Shown instead of a screen when browser storage cannot be used. Nothing is written in this
 * state, so whatever is stored stays as it is (STO-7).
 */
export function StorageProblem({ error }: { readonly error: unknown }) {
  const upgrade = error instanceof StorageUpgradeError;
  return (
    <main className="tb-message" role="alert" data-testid="storage-problem">
      <h1>{upgrade ? "Your boards could not be updated" : "Storage is not available"}</h1>
      {upgrade ? (
        <p>
          This version of Triya Board stores boards in a new format, and converting your boards did
          not succeed. Nothing was changed: your boards are still stored as they were. Reload to try
          again.
        </p>
      ) : (
        <p>
          Triya Board keeps your boards in this browser&apos;s storage, and the browser did not
          allow that. Private windows and some privacy settings block it. Nothing was lost.
        </p>
      )}
      <button
        type="button"
        className="tb-button tb-button--primary"
        onClick={() => window.location.reload()}
      >
        Reload
      </button>
    </main>
  );
}
