/**
 * What the app shell does not need to show its first screen: the service worker and its
 * "Reload to update" prompt, and the About panel. This chunk is downloaded once start-up is over,
 * or at once when About is asked for earlier (PERF-1: the shell's size budget).
 */
import { useEffect } from "react";
import { TRASH_EXPIRY_CHECK_INTERVAL_MS } from "@/core/limits";
import { AboutDialog } from "@/features/about";
import { openStorage, requestPersistentStorage } from "@/storage";
import { UpdatePrompt } from "./UpdatePrompt";

export interface BackgroundProps {
  /** False on a phone, which never opens storage. */
  readonly withStorage: boolean;
  readonly aboutOpen: boolean;
  readonly onCloseAbout: () => void;
}

/** Removes what has been in the Trash for its full 30 days (TRASH-2). */
function removeExpiredTrash(): void {
  openStorage()
    .then((storage) => storage.trash.purgeExpired())
    .catch((error: unknown) => {
      console.error("Expired Trash items could not be removed", error);
    });
}

export function Background({ withStorage, aboutOpen, onCloseAbout }: BackgroundProps) {
  useEffect(() => {
    if (!withStorage) return;
    // The answer changes nothing the user sees (ARCHITECTURE §5.1).
    void requestPersistentStorage();
    // The Trash is checked now, once start-up is over, and then daily while the app is open.
    removeExpiredTrash();
    const daily = window.setInterval(removeExpiredTrash, TRASH_EXPIRY_CHECK_INTERVAL_MS);
    return () => window.clearInterval(daily);
  }, [withStorage]);

  return (
    <>
      <UpdatePrompt />
      {aboutOpen ? <AboutDialog onClose={onCloseAbout} /> : null}
    </>
  );
}
