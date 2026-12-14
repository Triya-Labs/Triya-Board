import "./revisions.css";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { documentName } from "@/core/fileName";
import type { BoardRecord, RevisionRecord } from "@/core/model";
import type { CanvasMenuItem, InitialScene } from "@/excalidraw";
import { BoardCanvas } from "@/excalidraw";
import type { Storage } from "@/storage";
import { openStorage } from "@/storage";
import { Skeleton } from "@/ui/kit/Skeleton";
import { showNotice } from "@/ui/noticeStore";
import { StorageProblem } from "@/ui/StorageProblem";
import { startup } from "@/ui/startupSignal";
import { useThemeStore } from "@/ui/themeStore";
import { saveFile } from "./saveFile";

export interface RevisionScreenProps {
  readonly boardId: string;
  readonly revisionId: string;
}

type View =
  | { readonly status: "loading" }
  | { readonly status: "missing" }
  | { readonly status: "failed"; readonly error: unknown }
  | {
      readonly status: "open";
      readonly storage: Storage;
      readonly board: BoardRecord;
      readonly revision: RevisionRecord;
      readonly scene: InitialScene;
    };

/**
 * An issued revision, opened read-only (REV-7): the whole board as it was frozen, on a canvas
 * that cannot be drawn on. Nothing on this screen writes to storage; the content of a revision
 * never changes (REV-5).
 */
export function RevisionScreen({ boardId, revisionId }: RevisionScreenProps) {
  const theme = useThemeStore((state) => state.theme);
  const toggleTheme = useThemeStore((state) => state.toggle);
  const [, navigate] = useLocation();
  const [view, setView] = useState<View>({ status: "loading" });
  const [shown, setShown] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setView({ status: "loading" });
    setShown(false);
    (async () => {
      const storage = await openStorage();
      const [board, revision] = await Promise.all([
        storage.boards.get(boardId),
        storage.revisions.get(revisionId),
      ]);
      if (!board || !revision || revision.boardId !== boardId) {
        if (!cancelled) setView({ status: "missing" });
        return;
      }
      const scene = await storage.revisions.scene(revisionId);
      if (!cancelled) setView({ status: "open", storage, board, revision, scene });
    })()
      .catch((error: unknown) => {
        console.error("The revision could not be opened", error);
        if (!cancelled) setView({ status: "failed", error });
      })
      .finally(() => startup.markSettled());
    return () => {
      cancelled = true;
    };
  }, [boardId, revisionId]);

  const open = view.status === "open" ? view : undefined;
  const name = open
    ? documentName({
        title: open.board.title,
        number: open.board.number,
        revision: open.revision.label,
      })
    : undefined;

  useEffect(() => {
    if (name === undefined) return;
    document.title = `${name} · Triya Board`;
    return () => {
      document.title = "Triya Board";
    };
  }, [name]);

  const storage = open?.storage;
  const exportPdf = useMemo(() => {
    if (!storage) return undefined;
    return () => {
      setExporting(true);
      storage.revisions
        .pdf(revisionId)
        .then(saveFile, (error: unknown) => {
          console.error("The stored PDF could not be read", error);
          showNotice("error", "The stored PDF could not be read.");
        })
        .finally(() => setExporting(false));
    };
  }, [storage, revisionId]);

  const menuItems = useMemo<CanvasMenuItem[]>(() => {
    const items: CanvasMenuItem[] = [
      {
        id: "back-to-board",
        label: "Back to the board",
        group: "board",
        icon: "board",
        onSelect: () => navigate(`/b/${boardId}`),
      },
    ];
    if (exportPdf) {
      items.push({
        id: "export-issued-pdf",
        label: "Export the issued PDF",
        group: "output",
        icon: "download",
        onSelect: exportPdf,
      });
    }
    items.push(
      { id: "home", label: "Home", group: "board", icon: "home", onSelect: () => navigate("/") },
      {
        id: "toggle-theme",
        label: theme === "dark" ? "Light mode" : "Dark mode",
        group: "view",
        icon: theme === "dark" ? "theme-light" : "theme-dark",
        onSelect: toggleTheme,
      },
    );
    return items;
  }, [navigate, boardId, exportPdf, theme, toggleTheme]);

  if (view.status === "loading") return <main aria-busy="true" />;
  if (view.status === "failed") return <StorageProblem error={view.error} />;
  if (view.status === "missing") {
    return (
      <main className="tb-message" data-testid="revision-missing">
        <h1>This revision is not here</h1>
        <p>
          It may have been withdrawn, or the link may be from another device. A withdrawn revision
          stays in the Trash for 30 days.
        </p>
        <Link href={`/b/${boardId}`} className="tb-button tb-button--primary">
          Go to the board
        </Link>
        <Link href="/trash" className="tb-button">
          Open the Trash
        </Link>
      </main>
    );
  }

  const { revision, scene } = view;
  return (
    <main
      className="tb-editor"
      data-testid="revision-view"
      data-label={revision.label}
      data-shown={shown}
    >
      <BoardCanvas
        key={revision.id}
        theme={theme}
        initialScene={scene}
        readOnly
        name={name}
        menuItems={menuItems}
        onReady={() => setShown(true)}
        loadingFallback={<Skeleton />}
        errorFallback={
          <div className="tb-editor__message" role="alert">
            <p>The canvas could not be loaded. Check your connection, then reload.</p>
          </div>
        }
      />
      <div className="tb-revision-bar" role="status" data-testid="revision-view-banner">
        <span>
          Rev {revision.label} · {revision.date} · read-only, as issued
        </span>
        <button
          type="button"
          className="tb-button"
          data-testid="revision-view-export"
          disabled={exporting}
          onClick={exportPdf}
        >
          Export PDF
        </button>
        <Link
          href={`/b/${boardId}`}
          className="tb-button tb-button--primary"
          data-testid="revision-view-back"
        >
          Back to the board
        </Link>
      </div>
    </main>
  );
}
