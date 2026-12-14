import "./quickOpen.css";
import type { KeyboardEvent } from "react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FolderRecord, ProjectRecord } from "@/core/model";
import type { QuickOpenEntry } from "@/core/quickOpen";
import { moveActive, quickOpenList } from "@/core/quickOpen";
import { searchTerms } from "@/core/search";
import { locationPath } from "@/core/tree";
import { Highlight } from "@/features/search";
import { openStorage } from "@/storage";
import { Icon } from "@/ui/icons";
import { Chip } from "@/ui/kit/Chip";
import { openerFor, pushLayer, restoreFocus } from "@/ui/kit/layers";

export interface QuickOpenProps {
  /** The board open in the editor: left out of the recent list, marked among search results. */
  readonly currentBoardId: string;
  /** What was typed before the field was there (its first download). */
  readonly initialQuery?: string;
  readonly onOpen: (boardId: string) => void;
  readonly onClose: () => void;
}

interface Listing {
  readonly boards: Parameters<typeof quickOpenList>[0];
  readonly projects: readonly ProjectRecord[];
  readonly folders: readonly FolderRecord[];
}

/**
 * Quick open (TREE-14, REDESIGN.md §4.2): Ctrl+P, or the search button in the Explorer by
 * touch. A field and the boards it finds, by number, title or the words on the canvas (those
 * are marked as found "on the drawing"), recently opened first; Enter or a tap opens one.
 * Its own component, since Excalidraw does not export its command palette.
 *
 * A combobox over a list box (WAI-ARIA): the keyboard stays in the field, the arrows move the
 * highlighted board, Escape closes and the keyboard goes back where it was.
 */
export function QuickOpen({ currentBoardId, initialQuery = "", onOpen, onClose }: QuickOpenProps) {
  const listId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [opener] = useState(() => openerFor(document.activeElement));
  const [listing, setListing] = useState<Listing>();
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    let cancelled = false;
    openStorage()
      .then(async (storage) => {
        const [boards, projects, folders] = await Promise.all([
          storage.boards.listRecent(),
          storage.projects.list(),
          storage.folders.listAll(),
        ]);
        if (!cancelled) setListing({ boards, projects, folders });
      })
      .catch((error: unknown) => console.error("Quick open could not read the boards", error));
    return () => {
      cancelled = true;
    };
  }, []);

  useLayoutEffect(() => {
    field.current?.focus({ preventScroll: true });
    return pushLayer({
      element: () => dialog.current,
      onEscape: () => close.current(),
      opener: opener.opener,
    });
  }, [opener]);
  useEffect(() => () => restoreFocus(opener), [opener]);

  const entries = useMemo(
    () => (listing ? quickOpenList(listing.boards, query, currentBoardId) : []),
    [listing, query, currentBoardId],
  );
  const terms = useMemo(() => searchTerms(query), [query]);
  const shown = Math.min(active, entries.length - 1);

  // The highlighted board stays in sight as the arrows move it.
  useLayoutEffect(() => {
    list.current?.querySelector(`[data-index="${shown}"]`)?.scrollIntoView({ block: "nearest" });
  }, [shown]);

  const open = (entry: QuickOpenEntry | undefined) => {
    if (entry) onOpen(entry.board.id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const next = (step: 1 | -1) => {
      event.preventDefault();
      setActive(moveActive(shown, entries.length, step));
    };
    const mod = event.ctrlKey || event.metaKey;
    if (event.key === "ArrowDown" || (mod && event.key.toLowerCase() === "p")) next(1);
    else if (event.key === "ArrowUp") next(-1);
    else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      open(entries[shown]);
    }
  };

  const place = (entry: QuickOpenEntry) =>
    listing
      ? locationPath(listing.projects, listing.folders, entry.board.projectId, entry.board.folderId)
      : "";

  const optionId = (index: number) => `${listId}-${index}`;
  const blank = terms.length === 0;

  return (
    // A tap outside closes it, as Escape does.
    <div
      className="tb-quick-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialog}
        className="tb-quick"
        role="dialog"
        aria-modal="true"
        aria-label="Go to a board"
        data-testid="quick-open"
      >
        <div className="tb-quick__field">
          <Icon name="search" />
          <input
            ref={field}
            className="tb-quick__input"
            data-testid="quick-open-input"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={shown >= 0 ? optionId(shown) : undefined}
            aria-label="Board number, title or words on the drawing"
            placeholder="Go to a board: number, title or words on the drawing"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <p className="tb-quick__heading" aria-live="polite" data-testid="quick-open-summary">
          {!listing
            ? "Reading the boards…"
            : blank
              ? entries.length > 0
                ? "Recently opened"
                : "There are no other boards yet."
              : entries.length > 0
                ? `${entries.length} ${entries.length === 1 ? "board" : "boards"}`
                : `No board has “${query.trim()}” in its number, title or drawing.`}
        </p>
        {entries.length > 0 ? (
          <div ref={list} id={listId} className="tb-quick__list" role="listbox" aria-label="Boards">
            {entries.map((entry, index) => {
              const { board } = entry;
              const current = board.id === currentBoardId;
              return (
                // biome-ignore lint/a11y/useKeyWithClickEvents: the field holds the keyboard (combobox).
                <div
                  key={board.id}
                  id={optionId(index)}
                  className="tb-quick__option"
                  role="option"
                  aria-selected={index === shown}
                  tabIndex={-1}
                  data-index={index}
                  data-testid="quick-open-option"
                  data-board={board.id}
                  data-number={board.number ?? ""}
                  onPointerMove={() => {
                    if (index !== shown) setActive(index);
                  }}
                  onClick={() => open(entry)}
                >
                  <Icon name="board" />
                  <span className="tb-quick__text">
                    <span className="tb-quick__name">
                      {board.number ? (
                        <span className="tb-quick__number">
                          <Highlight text={board.number} terms={terms} />
                        </span>
                      ) : null}
                      <Highlight text={board.title} terms={terms} />
                    </span>
                    <span className="tb-quick__place">{place(entry)}</span>
                    {entry.snippet !== null ? (
                      <span className="tb-quick__snippet" data-testid="quick-open-snippet">
                        On the drawing: <Highlight text={entry.snippet} terms={terms} />
                      </span>
                    ) : null}
                  </span>
                  {current ? <Chip testId="quick-open-current">Open</Chip> : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
