import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { openLayerCount } from "@/ui/kit/layers";
import type { SideHost } from "./EditorScreen";
import { setQuickOpen, useEditorExplorer } from "./editorExplorer";

/**
 * The Explorer panel and quick open, downloaded the first time either is asked for (TREE-14,
 * PERF-1). One download: they share the tree's code with Home.
 */
type SideModule = typeof import("./ExplorerPanel");

export interface EditorSideProps {
  /** The board open in the editor. */
  readonly boardId: string;
}

/** Whether a key press is someone typing: in a field, or in a text on the canvas. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

/** Loads a module the first time `wanted` is true. */
function useLoadedWhen<T>(wanted: boolean, load: () => Promise<T>, what: string): T | undefined {
  const [module, setModule] = useState<T>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `load` is a fixed import.
  useEffect(() => {
    if (!wanted || module) return;
    let cancelled = false;
    load().then(
      (loaded) => {
        if (!cancelled) setModule(() => loaded);
      },
      (error: unknown) => console.error(`${what} could not be loaded`, error),
    );
    return () => {
      cancelled = true;
    };
  }, [wanted, module]);
  return module;
}

const loadSide = () => import("./ExplorerPanel");

/**
 * What stands beside the board (TREE-14): the Explorer panel and quick open. The editor screen
 * hands this to the route once the board's tools have arrived, and the route keeps it while the
 * person goes from board to board, so the panel stays open, scrolled where it was, as boards
 * change under it. Opening a board here goes the way leaving through Home goes: the editor of
 * the old board saves, then lets go of its lock, as it unmounts (ARCHITECTURE §5.4).
 *
 * Ctrl+P (⌘P on a Mac) opens quick open anywhere on the board, except while a text is being
 * typed or a dialog or menu is open. Excalidraw would otherwise answer it with a hint about its
 * own command palette, and the browser with printing.
 */
export function EditorSide({ boardId }: EditorSideProps) {
  const [, navigate] = useLocation();
  const open = useEditorExplorer((state) => state.open);
  const quickOpen = useEditorExplorer((state) => state.quickOpen);
  const parts = useLoadedWhen<SideModule>(open || quickOpen, loadSide, "The Explorer");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "p" || !(event.ctrlKey || event.metaKey)) return;
      if (event.shiftKey || event.altKey || event.isComposing || isTyping(event.target)) return;
      if (openLayerCount() > 0) return;
      // Before Excalidraw, which listens on the document, and before the browser prints.
      event.preventDefault();
      event.stopPropagation();
      setQuickOpen(true);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  // The first Ctrl+P downloads quick open. What is typed in that moment is kept for its field,
  // and kept from the canvas, where a letter would pick a drawing tool.
  const typedEarly = useRef("");
  const waiting = quickOpen && !parts;
  useEffect(() => {
    if (!waiting) return;
    typedEarly.current = "";
    const onKeyDown = (event: KeyboardEvent) => {
      // Once its field is there and has the keyboard, the field takes the keys itself.
      if (isTyping(event.target)) return;
      if (event.key === "Escape") setQuickOpen(false);
      else if (event.key === "Backspace") typedEarly.current = typedEarly.current.slice(0, -1);
      else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        typedEarly.current += event.key;
      } else if (event.key !== "Enter") return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [waiting]);

  // Toasts and the first-use cue make room for the panel (explorerPanel.css).
  useEffect(() => {
    const root = document.documentElement;
    if (open) root.dataset.explorer = "open";
    else delete root.dataset.explorer;
    return () => {
      delete root.dataset.explorer;
    };
  }, [open]);

  // Quick open is a moment's choice: it does not outlive the board screen.
  useEffect(() => () => setQuickOpen(false), []);

  const openBoard = useCallback(
    (id: string) => {
      if (id !== boardId) navigate(`/b/${id}`);
    },
    [boardId, navigate],
  );
  const closeQuickOpen = useCallback(() => setQuickOpen(false), []);
  const pick = useCallback(
    (id: string) => {
      setQuickOpen(false);
      openBoard(id);
    },
    [openBoard],
  );

  return createPortal(
    <>
      {open && parts ? <parts.ExplorerPanel boardId={boardId} onOpenBoard={openBoard} /> : null}
      {quickOpen && parts ? (
        <parts.QuickOpen
          currentBoardId={boardId}
          initialQuery={typedEarly.current}
          onOpen={pick}
          onClose={closeQuickOpen}
        />
      ) : null}
    </>,
    sideHost().root,
  );
}

let host: SideHost | undefined;

/** The side and its element, made once: every board's editor takes in the same one. */
export function sideHost(): SideHost {
  if (!host) {
    const root = document.createElement("div");
    root.className = "tb-side-root";
    host = { Component: EditorSide, root };
  }
  return host;
}
