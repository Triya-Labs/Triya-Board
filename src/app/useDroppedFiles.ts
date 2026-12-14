import { useEffect } from "react";
import { useLocation } from "wouter";
import { isExcalidrawFileName } from "@/core/drawingFileName";
import { showNotice } from "@/ui/noticeStore";
import { loadHome } from "./screenLoaders";

function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes("Files") ?? false;
}

/**
 * Opens `.excalidraw` files that are dropped anywhere on the app as new boards in Unfiled
 * (EXP-5), or in the folder or project they were dropped on in the Explorer (TREE-10).
 *
 * On a board the canvas has a drop handler of its own, which would load such a file *into* the
 * open board, replacing its drawing. So the drop is taken here first, in the capture phase on
 * the window, and never reaches the canvas. Anything else dropped on a board, a picture for
 * example, is left to the canvas. Excalidraw itself is not touched (DECISIONS D-023).
 */
export function useDroppedFiles(): void {
  const [, navigate] = useLocation();

  useEffect(() => {
    const onBoard = () => window.location.pathname.startsWith("/b/");

    const allowDrop = (event: DragEvent) => {
      // Without this the browser refuses the drop and opens the file in place of the app.
      if (carriesFiles(event)) event.preventDefault();
    };

    const openDropped = (event: DragEvent) => {
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length === 0) return;
      const drawings = onBoard() ? files.filter((file) => isExcalidrawFileName(file.name)) : files;
      // On a board, only drawings are taken; the rest of the drop belongs to the canvas.
      if (drawings.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      // Where they were dropped: an Explorer row puts them in its folder (TREE-10).
      const where = event.target instanceof Element ? event.target : null;
      loadHome()
        .then((home) => home.openFilesAndShow(drawings, navigate, home.dropPlaceOf(where)))
        .catch((error: unknown) => {
          console.error("The dropped files could not be opened", error);
          showNotice("error", "The dropped files could not be opened.");
        });
    };

    window.addEventListener("dragover", allowDrop);
    window.addEventListener("drop", openDropped, { capture: true });
    return () => {
      window.removeEventListener("dragover", allowDrop);
      window.removeEventListener("drop", openDropped, { capture: true });
    };
  }, [navigate]);
}
