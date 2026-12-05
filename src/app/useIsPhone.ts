import { useSyncExternalStore } from "react";
import { isPhoneViewport } from "@/core/viewport";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  window.addEventListener("orientationchange", onChange);
  return () => {
    window.removeEventListener("resize", onChange);
    window.removeEventListener("orientationchange", onChange);
  };
}

function getSnapshot(): boolean {
  return isPhoneViewport({ width: window.innerWidth, height: window.innerHeight });
}

/** True while the viewport is phone-sized. Follows resizes and rotation. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot);
}
