import "./UpdatePrompt.css";
import { registerSW } from "virtual:pwa-register";
import { useEffect, useRef, useState } from "react";
import { saveEverything } from "@/ui/beforeReload";
import { startup } from "@/ui/startupSignal";

/**
 * Registers the service worker and offers a new version when one is waiting (ARCHITECTURE §11).
 * An update is never applied on its own: the user decides when to reload, so a drawing session
 * is not interrupted.
 */
export function UpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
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
    // Whatever was drawn in the last moment is written first: the reload must not lose it.
    await saveEverything();
    // The waiting service worker takes over once told to, and the page must then reload to run
    // the new version. The plugin reloads only if this page was already controlled when it
    // registered; a page on its very first visit was not, so listen for the hand-over here too.
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
      once: true,
    });
    void updateServiceWorker.current?.();
  };

  return (
    <div className="tb-update-prompt" role="alert" data-testid="update-prompt">
      <span>A new version of Triya Board is ready.</span>
      <div className="tb-update-prompt__actions">
        <button
          type="button"
          className="tb-button tb-button--primary"
          onClick={() => void applyUpdate()}
        >
          Reload to update
        </button>
        <button type="button" className="tb-button" onClick={() => setNeedRefresh(false)}>
          Later
        </button>
      </div>
    </div>
  );
}
