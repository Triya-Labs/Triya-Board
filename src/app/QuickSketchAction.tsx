import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { openStorage, rememberLaunch } from "@/storage";
import { StorageProblem } from "@/ui/StorageProblem";

/**
 * Carries out `/?action=quick-sketch` (HOME-4): creates a blank board in Unfiled and opens it in place of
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
