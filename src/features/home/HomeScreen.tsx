import "./HomeScreen.css";
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import type { BoardRecord } from "@/core/model";
import { openStorage, rememberLaunch } from "@/storage";
import { StorageProblem } from "@/ui/StorageProblem";
import { startup } from "@/ui/startupSignal";

export interface HomeScreenProps {
  /** Creates a blank board in Unfiled and opens it (HOME-2). */
  readonly onQuickSketch: () => void;
}

type Listing =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly error: unknown }
  | { readonly status: "ready"; readonly boards: readonly BoardRecord[] };

// Made on first use: building a date formatter takes the browser several milliseconds, which a
// start that goes straight to the canvas should not pay (PERF-1).
let dateFormat: Intl.DateTimeFormat | undefined;
function formatDate(time: number): string {
  dateFormat ??= new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
  return dateFormat.format(time);
}

/**
 * The start screen: a way to begin a sketch at once and a way back to every board. This is the
 * minimal version; projects, folders, search and the Trash arrive in Phase 2.
 *
 * On the very first launch there is nothing to list, so the app goes straight to a blank canvas
 * instead (HOME-3).
 */
export function HomeScreen({ onQuickSketch }: HomeScreenProps) {
  const [listing, setListing] = useState<Listing>({ status: "loading" });
  const [, navigate] = useLocation();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const storage = await openStorage();
      // A first launch normally never gets here: the app opens the first board directly. This
      // covers a device where the launch hint is unavailable or has outlived the stored data.
      const first = await storage.boards.createFirstBoardOnFirstRun();
      rememberLaunch();
      if (cancelled) return;
      if (first) {
        navigate(`/b/${first.id}`, { replace: true });
        return;
      }
      const boards = await storage.boards.listRecent();
      if (cancelled) return;
      setListing({ status: "ready", boards });
      startup.markSettled();
    })().catch((error: unknown) => {
      console.error("The boards could not be listed", error);
      if (!cancelled) setListing({ status: "failed", error });
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  useEffect(() => {
    document.title = "Triya Board";
  }, []);

  if (listing.status === "loading") {
    // Nothing is drawn while storage is read: on a first launch the canvas replaces this at once.
    return <main className="tb-home" aria-busy="true" />;
  }
  if (listing.status === "failed") {
    return <StorageProblem error={listing.error} />;
  }

  return (
    <main className="tb-home" data-testid="home">
      <header className="tb-home__header">
        <h1>Triya Board</h1>
        <button
          type="button"
          className="tb-button tb-button--primary tb-home__quick"
          data-testid="quick-sketch"
          aria-keyshortcuts="Alt+N"
          onClick={onQuickSketch}
        >
          Quick sketch
          <kbd className="tb-home__shortcut">Alt+N</kbd>
        </button>
      </header>

      <section aria-labelledby="tb-home-unfiled">
        <h2 id="tb-home-unfiled">Unfiled</h2>
        {listing.boards.length === 0 ? (
          <p className="tb-home__empty">No boards yet. Start with a quick sketch.</p>
        ) : (
          <ul className="tb-home__boards" data-testid="board-list">
            {listing.boards.map((board) => (
              <li key={board.id}>
                <Link href={`/b/${board.id}`} className="tb-home__board" data-testid="board-link">
                  <span className="tb-home__board-title">{board.title}</span>
                  <span className="tb-home__board-meta">
                    Opened {formatDate(board.lastOpenedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
