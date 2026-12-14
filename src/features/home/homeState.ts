import type {
  CollectionPlace,
  CollectionSort,
  CollectionView,
  QuickFilter,
  ShortDate,
} from "@/core/collection";
import {
  clampPaneWidth,
  DEFAULT_SORT,
  isCollectionSort,
  isCollectionView,
  RECENT_PLACE,
  shortDateKind,
} from "@/core/collection";
import { HOME_PANE_DEFAULT_PX, HOME_PANE_MAX_PX, HOME_PANE_MIN_PX } from "@/core/limits";
import type { SettingsMap } from "@/core/model";
import type { Storage } from "@/storage";

/**
 * How Home is set to show its boards (UI-18). It outlives the screen while the app is open, so
 * coming back from a board finds the same place, view, order, filter and scroll position. View,
 * order and the pane width are also remembered on this device for the next start.
 */
export interface HomeViewState {
  readonly place: CollectionPlace;
  readonly view: CollectionView;
  readonly sort: CollectionSort;
  readonly filter: QuickFilter;
  readonly paneWidth: number;
}

const PANE_LIMITS = {
  min: HOME_PANE_MIN_PX,
  max: HOME_PANE_MAX_PX,
  initial: HOME_PANE_DEFAULT_PX,
} as const;

export function paneWidthWithin(width: unknown): number {
  return clampPaneWidth(width, PANE_LIMITS);
}

let kept: HomeViewState | undefined;
/** Where the main pane was scrolled to, by the place it showed. */
let keptScroll: { readonly place: string; readonly top: number } | undefined;

/** The state to start Home with: as it was left, or as remembered on this device. */
export function initialHomeView(remembered: SettingsMap["homeView"] | undefined): HomeViewState {
  if (kept) return kept;
  return {
    place: RECENT_PLACE,
    view: isCollectionView(remembered?.view) ? remembered.view : "grid",
    sort: isCollectionSort(remembered?.sort) ? remembered.sort : DEFAULT_SORT,
    filter: "all",
    paneWidth: paneWidthWithin(remembered?.paneWidth),
  };
}

/** Keeps the state for the next time Home is shown, and its lasting part on this device. */
export function keepHomeView(state: HomeViewState, storage: Storage | undefined): void {
  const before = kept;
  kept = state;
  if (
    !storage ||
    (before &&
      before.view === state.view &&
      before.sort.key === state.sort.key &&
      before.sort.descending === state.sort.descending &&
      before.paneWidth === state.paneWidth)
  ) {
    return;
  }
  storage.settings
    .set("homeView", { view: state.view, sort: state.sort, paneWidth: state.paneWidth })
    .catch((error: unknown) => console.error("Home's view could not be remembered", error));
}

export function placeKey(place: CollectionPlace): string {
  return place.kind === "project" || place.kind === "folder"
    ? `${place.kind}:${place.id}`
    : place.kind;
}

export function keepScroll(place: CollectionPlace, top: number): void {
  keptScroll = { place: placeKey(place), top };
}

/** Where to scroll the main pane to when it shows `place` again, if it was left there. */
export function keptScrollFor(place: CollectionPlace): number | undefined {
  return keptScroll?.place === placeKey(place) ? keptScroll.top : undefined;
}

// ---- Dates. The formatters are made on first use: making one costs the browser several
// milliseconds, which a start that goes straight to the canvas should not pay (D-025). ----

let dayMonth: Intl.DateTimeFormat | undefined;
let dayMonthYear: Intl.DateTimeFormat | undefined;
let full: Intl.DateTimeFormat | undefined;

function shortWords(kind: ShortDate, time: number): string {
  switch (kind.kind) {
    case "today":
      return "Today";
    case "yesterday":
      return "Yesterday";
    case "this-year":
      dayMonth ??= new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
      return dayMonth.format(time);
    case "other-year":
      dayMonthYear ??= new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });
      return dayMonthYear.format(time);
  }
}

/** "Today", "Yesterday", "11 Dec" or "11 Dec 2025". */
export function shortDate(time: number, now = Date.now()): string {
  return shortWords(shortDateKind(time, now), time);
}

/** "14 Dec 2026, 13:44", for tooltips and screen readers. */
export function fullDate(time: number): string {
  full ??= new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
  return full.format(time);
}

/** A date of issue as the person typed it, `YYYY-MM-DD`, as "11 Dec 2026". */
export function issueDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;
  dayMonthYear ??= new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });
  return dayMonthYear.format(new Date(year, month - 1, day));
}
