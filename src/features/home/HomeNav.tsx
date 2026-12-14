import type { KeyboardEvent, PointerEvent } from "react";
import { useCallback, useRef, useState } from "react";
import { Link } from "wouter";
import type { CollectionPlace } from "@/core/collection";
import { HOME_PANE_KEY_STEP_PX, HOME_PANE_MAX_PX, HOME_PANE_MIN_PX } from "@/core/limits";
import type { IconName } from "@/ui/icons";
import { Icon } from "@/ui/icons";
import { paneWidthWithin } from "./homeState";

const DRAWER_KEY = "triya:home-drawer";

function readDrawer(): boolean {
  try {
    return window.sessionStorage.getItem(DRAWER_KEY) === "open";
  } catch {
    return false;
  }
}

/**
 * Whether the left pane is shown where it is a drawer (an upright iPad, UI-18). It starts
 * closed, so the boards have the full width, and stays as the person left it while the tab is
 * open. Wider windows always show the pane.
 */
export function useDrawer(): { readonly open: boolean; readonly toggle: () => void } {
  const [open, setOpen] = useState(readDrawer);
  const toggle = useCallback(() => {
    setOpen((current) => {
      try {
        window.sessionStorage.setItem(DRAWER_KEY, current ? "closed" : "open");
      } catch {
        // Without session storage the drawer is simply not remembered.
      }
      return !current;
    });
  }, []);
  return { open, toggle };
}

/** Recent and All boards, above the Explorer. */
export function NavPlaces({
  place,
  recentCount,
  allCount,
  onPlace,
}: {
  /** The place the main pane shows, or null while it shows a search. */
  readonly place: CollectionPlace | null;
  readonly recentCount: number;
  readonly allCount: number;
  readonly onPlace: (place: CollectionPlace) => void;
}) {
  const entry = (kind: "recent" | "all", label: string, icon: IconName, count: number) => (
    <li>
      <button
        type="button"
        className="tb-home__place"
        data-testid={`nav-${kind}`}
        aria-current={place?.kind === kind ? "page" : undefined}
        onClick={() => onPlace({ kind })}
      >
        <Icon name={icon} />
        <span className="tb-home__place-name">{label}</span>
        <span className="tb-home__place-count">{count}</span>
      </button>
    </li>
  );
  return (
    <ul className="tb-home__places">
      {entry("recent", "Recent", "revision", recentCount)}
      {entry("all", "All boards", "board", allCount)}
    </ul>
  );
}

/** The Trash, with how many items are in it (TRASH-1). */
export function TrashLink({ count }: { readonly count: number }) {
  return (
    <Link href="/trash" className="tb-home__place tb-home__trash" data-testid="open-trash">
      <Icon name="trash" />
      <span className="tb-home__place-name">Trash</span>
      {count > 0 ? (
        <span className="tb-home__place-count" data-testid="trash-count">
          {count}
        </span>
      ) : null}
    </Link>
  );
}

/**
 * The handle between the panes: drag it, or use the arrow keys, to make the left pane wider or
 * narrower (UI-18). The width is remembered. By touch the pane keeps its width: a handle a
 * finger can hit would take more room than it gives.
 */
export function PaneSplitter({
  width,
  onResize,
  onResized,
}: {
  readonly width: number;
  /** While dragging. */
  readonly onResize: (width: number) => void;
  /** When a drag ends or a key is pressed: the width to keep. */
  readonly onResized: (width: number) => void;
}) {
  const drag = useRef<{ readonly startX: number; readonly startWidth: number } | null>(null);
  const last = useRef(width);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startWidth: width };
    last.current = width;
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const next = paneWidthWithin(drag.current.startWidth + event.clientX - drag.current.startX);
    if (next === last.current) return;
    last.current = next;
    onResize(next);
  };
  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    onResized(last.current);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (event.key === "ArrowLeft") next = width - HOME_PANE_KEY_STEP_PX;
    else if (event.key === "ArrowRight") next = width + HOME_PANE_KEY_STEP_PX;
    else if (event.key === "Home") next = HOME_PANE_MIN_PX;
    else if (event.key === "End") next = HOME_PANE_MAX_PX;
    if (next === null) return;
    event.preventDefault();
    onResized(paneWidthWithin(next));
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable window splitter (WAI-ARIA) has no HTML element; <hr> cannot be moved.
    <div
      className="tb-home__splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label="Width of the projects pane"
      aria-controls="tb-home-nav"
      aria-valuemin={HOME_PANE_MIN_PX}
      aria-valuemax={HOME_PANE_MAX_PX}
      aria-valuenow={width}
      tabIndex={0}
      data-testid="pane-splitter"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
    />
  );
}
