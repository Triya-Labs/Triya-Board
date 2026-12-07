/**
 * Saves that must land before the app reloads itself, as "Reload to update" does (ARCHITECTURE
 * §11). An open board registers its save here; a reload the app starts waits for all of them,
 * instead of trusting the browser to finish a save that was started as the page went away.
 */
type Save = () => Promise<void>;

const saves = new Set<Save>();

/** Registers a save. Returns a function that removes it again. */
export function saveBeforeReload(save: Save): () => void {
  saves.add(save);
  return () => {
    saves.delete(save);
  };
}

/** Runs every registered save and waits for all of them, whether they succeed or not. */
export async function saveEverything(): Promise<void> {
  await Promise.allSettled([...saves].map((save) => save()));
}
