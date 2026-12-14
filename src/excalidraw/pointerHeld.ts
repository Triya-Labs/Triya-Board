/**
 * Whether the primary pointer button is held anywhere in the window, from the window's own
 * pointer events (capture phase, passive). Excalidraw's `cursorButton` can stay at "down" after a
 * right click, whose pointer up its context menu takes; this is the ground truth the dock waits
 * on before it resizes the canvas (D-062).
 */

let held = false;
let waiting: (() => void)[] = [];
let installed = false;

function release(): void {
  held = false;
  const run = waiting;
  waiting = [];
  for (const callback of run) callback();
}

/** Starts watching the window's pointer, once. */
export function install(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const options = { capture: true, passive: true } as const;
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (event.isPrimary && event.button === 0) held = true;
    },
    options,
  );
  window.addEventListener("pointerup", (event) => event.isPrimary && release(), options);
  window.addEventListener("pointercancel", (event) => event.isPrimary && release(), options);
  window.addEventListener("blur", release, options);
}

/** True while the primary button or a finger is down. Starts watching on first use. */
export function primaryPointerHeld(): boolean {
  install();
  return held;
}

/** Runs `callback` once the primary pointer is released, or now if it is not held. */
export function afterPointerRelease(callback: () => void): void {
  install();
  if (held) waiting.push(callback);
  else callback();
}
