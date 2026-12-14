import { useEffect } from "react";
import { THUMBNAIL_BACKFILL_DELAY_MS } from "@/core/limits";
import type { Storage } from "@/storage";

/**
 * Mounted by Home: once Home has been on screen a moment, makes pictures for boards that have
 * none, at most ten a visit, and stops when Home goes. Shows nothing. A start that goes straight
 * to a board never mounts it.
 */
export function ThumbnailBackfill({ storage }: { readonly storage: Storage }) {
  useEffect(() => {
    let left = false;
    const timer = setTimeout(() => {
      import("./backfill")
        .then((job) => (left ? 0 : job.backfillOnHome(storage, () => left)))
        .catch((error: unknown) =>
          console.error("Missing board pictures could not be made", error),
        );
    }, THUMBNAIL_BACKFILL_DELAY_MS);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [storage]);
  return null;
}
