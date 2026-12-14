import "./UpdatePrompt.css";
import { registerSW } from "virtual:pwa-register";
import { useEffect, useRef, useState } from "react";
import { UPDATE_NUDGE_MS, UPDATE_NUDGE_TRIES } from "@/core/limits";
import { saveEverything } from "@/ui/beforeReload";
import { startup } from "@/ui/startupSignal";

/**
 * Registers the service worker and offers a new version when one is waiting (ARCHITECTURE §11).
 * An update is never applied on its own: the user decides when to reload, so a drawing session
 * is not interrupted.
 */
export function UpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updating, setUpdating] = useState(false);
  const updateServiceWorker = useRef<(() => Promise<void>) | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    // Registering starts the download of everything needed offline. It waits until start-up is
    // over, so it never competes with getting the first canvas on screen (PERF-1).
    void startup.settled.then(() => {
      if (cancelled) return;
      updateServiceWorker.current = registerSW({
        immediate: true,
        onNeedRefresh: () => setNeedRefresh(true),
        onRegisterError(error: unknown) {
          console.error("Service worker registration failed", error);
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!needRefresh) {
    return null;
  }

  const applyUpdate = async () => {
    if (updating) return;
    setUpdating(true);
    // Whatever was drawn in the last moment is written first: the reload must not lose it.
    await saveEverything();
    // The waiting service worker takes over once told to, and the page must then reload to run
    // the new version. The plugin reloads only if this page was already controlled when it
    // registered; a page on its very first visit was not, so listen for the hand-over here too.
    let reloading = false;
    const reload = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", reload, { once: true });
    void updateServiceWorker.current?.();
    void nudgeWaitingVersion(() => reloading, reload);
  };

  return (
    <div className="tb-update-prompt" role="alert" data-testid="update-prompt">
      <span>A new version of Triya Board is ready.</span>
      <div className="tb-update-prompt__actions">
        <button
          type="button"
          className="tb-button tb-button--primary"
          aria-disabled={updating || undefined}
          onClick={() => void applyUpdate()}
        >
          {updating ? "Updating…" : "Reload to update"}
        </button>
        <button type="button" className="tb-button" onClick={() => setNeedRefresh(false)}>
          Later
        </button>
      </div>
    </div>
  );
}

/**
 * Chrome can leave the new version waiting after it was told to take over, when code is fetched
 * at that moment (DECISIONS D-089). Ask the waiting version again, directly; once it is active
 * but the hand-over was missed, reload; and in the end reload anyway, so the button never looks
 * stuck. A reload that still finds the update waiting offers it again.
 */
async function nudgeWaitingVersion(done: () => boolean, reload: () => void): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  for (let attempt = 0; attempt < UPDATE_NUDGE_TRIES; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, UPDATE_NUDGE_MS));
    if (done()) return;
    const waiting = registration?.waiting;
    if (waiting) {
      waiting.postMessage({ type: "SKIP_WAITING" });
    } else if (registration?.active && registration.active !== navigator.serviceWorker.controller) {
      reload();
      return;
    }
  }
  reload();
}
