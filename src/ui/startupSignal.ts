import { SERVICE_WORKER_DELAY_AFTER_STARTUP_MS, STARTUP_SETTLE_FALLBACK_MS } from "@/core/limits";
import { createStartupSignal } from "@/core/startup";

/**
 * The app's start-up signal. The first screen calls `startup.markSettled()` when it is usable;
 * background work such as registering the service worker waits for `startup.settled`.
 */
export const startup = createStartupSignal({
  delayMs: SERVICE_WORKER_DELAY_AFTER_STARTUP_MS,
  fallbackMs: STARTUP_SETTLE_FALLBACK_MS,
});
