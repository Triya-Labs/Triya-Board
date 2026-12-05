/**
 * Asks the browser to keep this site's data even when the device runs low on space
 * (ARCHITECTURE §5.1). Browsers decide by themselves or ask the user; either way the app works.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
