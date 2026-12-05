import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { openStorage, rememberLaunch } from "@/storage";
import { StorageProblem } from "@/ui/StorageProblem";

/** The address the installed app's "New quick sketch" shortcut opens (HOME-4). */
export const QUICK_SKETCH_ACTION = "quick-sketch";

/** True when the address asks for a quick sketch: `/?action=quick-sketch`. */
export function wantsQuickSketch(search: string): boolean {
  return new URLSearchParams(search).get("action") === QUICK_SKETCH_ACTION;
}

/**
 * Carries out `/?action=quick-sketch`: creates a blank board in Unfiled and opens it in place of
 * this address, so that going back does not make another one.
 */
export function QuickSketchAction() {
  const [, navigate] = useLocation();
  const started = useRef(false);
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    // Once, even where React runs effects twice.
    if (started.current) return;
    started.current = true;
    openStorage()
      .then((storage) => storage.boards.create())
      .then((board) => {
        rememberLaunch();
        navigate(`/b/${board.id}`, { replace: true });
      })
      .catch((failure: unknown) => {
        console.error("A new board could not be created", failure);
        setError(failure ?? new Error("unknown"));
      });
  }, [navigate]);

  return error === undefined ? <main aria-busy="true" /> : <StorageProblem error={error} />;
}
