import { useCallback, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { openStorage } from "@/storage";

/**
 * Quick sketch (HOME-2): a blank board in Unfiled, opened at once. Returns the action, and
 * listens for its keyboard shortcut, Alt+N, on every screen.
 *
 * Alt+N because the browser keeps Ctrl+N and Cmd+N for itself, and Excalidraw does not use it.
 */
export function useQuickSketch(): () => void {
  const [, navigate] = useLocation();
  const creating = useRef(false);

  const quickSketch = useCallback(() => {
    // A held key or a double tap must not make two boards.
    if (creating.current) return;
    creating.current = true;
    openStorage()
      .then((storage) => storage.boards.create())
      .then((board) => navigate(`/b/${board.id}`))
      .catch((error: unknown) => {
        console.error("A new board could not be created", error);
      })
      .finally(() => {
        creating.current = false;
      });
  }, [navigate]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "KeyN" || !event.altKey) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
      // Handled here, before the canvas sees it.
      event.preventDefault();
      event.stopPropagation();
      quickSketch();
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [quickSketch]);

  return quickSketch;
}
