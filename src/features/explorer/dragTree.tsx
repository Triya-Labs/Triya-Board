import type { ReactNode, PointerEvent as ReactPointerEvent, RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ItemRef, PlaceRef } from "@/core/explorer/items";
import { describeItems } from "@/core/explorer/items";
import {
  LONG_PRESS_SLOP_PX,
  TREE_DRAG_EDGE_PX,
  TREE_DRAG_HOLD_MS,
  TREE_DRAG_MOUSE_PX,
  TREE_DRAG_OPEN_MS,
  TREE_DRAG_SCROLL_PX,
} from "@/core/limits";
import { Icon } from "@/ui/icons";
import type { GestureEffect, GestureInput, GestureLimits, GestureState } from "./dragGesture";
import { autoScrollStep, gesturePointer, gestureStep, IDLE } from "./dragGesture";

/**
 * Drag and drop in the Explorer (TREE-9, REDESIGN.md §6.2, DECISIONS D-070): a row, or the whole
 * selection, is picked up by mouse, finger or pencil and dropped on a project or a folder. The
 * gesture itself is the pure machine in dragGesture.ts; this hook gives it the page's pointer
 * events and draws what it decides.
 *
 * While a drag is under way its pointer events are taken on the window, in the capture phase,
 * and go no further, so nothing else on the page (Excalidraw, in the editor's Explorer) sees the
 * gesture. Pointer moves only move the ghost and look at what is under it; React draws again
 * only when the target changes.
 */

const LIMITS: GestureLimits = {
  mousePx: TREE_DRAG_MOUSE_PX,
  holdMs: TREE_DRAG_HOLD_MS,
  slopPx: LONG_PRESS_SLOP_PX,
};

/** What a row stands for when something is dropped on it. */
export interface DropTarget {
  /** Where the items go: the project or folder itself, or the place a board is in. */
  readonly place: PlaceRef;
  /** The row of that place, drawn as the target with what is inside it. */
  readonly placeKey: string;
  /** The row under the pointer is a folded project or folder: it opens after a while. */
  readonly folded: boolean;
}

/** Whether the items may go there, from the same plan as "Move to…" (planMove). */
export type DropCheck =
  | { readonly ok: true; readonly moves: number }
  | { readonly ok: false; readonly reason: string };

export interface TreeDragOptions {
  readonly tree: RefObject<HTMLElement | null>;
  /** What a drag from this row carries, or null when it cannot be dragged (a project). */
  readonly itemsFor: (key: string) => readonly ItemRef[] | null;
  /**
   * What the row with this key stands for when these items are dropped on it. The empty space
   * under the rows carries `data-drop-tail` and a key of its own (D-048).
   */
  readonly targetOf: (key: string, items: readonly ItemRef[]) => DropTarget | null;
  readonly check: (items: readonly ItemRef[], place: PlaceRef) => DropCheck;
  readonly nameOf: (item: ItemRef) => string;
  readonly placeName: (place: PlaceRef) => string;
  /** Opens a folded project or folder. */
  readonly unfold: (key: string) => void;
  /** A finger or pencil drag began: the long-press menu, if it opened, closes. */
  readonly onStart: () => void;
  readonly onDrop: (items: readonly ItemRef[], place: PlaceRef) => void;
  /** Dropped where the items may not go: say why. */
  readonly onRefused: (reason: string) => void;
}

/** What is drawn while a drag is under way. */
export interface DragView {
  readonly items: readonly ItemRef[];
  /** The key of the row (or of the empty space) under the pointer. */
  readonly overKey: string | null;
  /** The row of the place the items would go to, or null over nothing that takes them. */
  readonly placeKey: string | null;
  readonly state: "none" | "into" | "here" | "refused";
  /** The second line of the ghost: where they go, or why they cannot. */
  readonly hint: string;
}

export interface TreeDrag {
  /** Give every row's `pointerdown` here, with the row's key, or null when it cannot be dragged. */
  readonly onRowPointerDown: (event: ReactPointerEvent, key: string | null) => void;
  /** The row a finger or pencil has held long enough to lift. */
  readonly armedKey: string | null;
  readonly view: DragView | null;
  /** The ghost that follows the pointer, to be drawn somewhere in the Explorer. */
  readonly ghost: ReactNode;
  /** True once, right after a drag: the click that ends it must not act on a row. */
  readonly takeClick: () => boolean;
}

interface Active {
  readonly items: readonly ItemRef[];
  /** The row under the pointer, and what it stands for. */
  overKey: string | null;
  target: DropTarget | null;
  check: DropCheck | null;
  x: number;
  y: number;
}

/** The nearest box that scrolls the list, or null for the page itself. */
function scrollerOf(element: HTMLElement | null): HTMLElement | null {
  for (let at = element?.parentElement ?? null; at; at = at.parentElement) {
    const overflow = getComputedStyle(at).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && at.scrollHeight > at.clientHeight) {
      return at;
    }
  }
  return null;
}

export function useTreeDrag(options: TreeDragOptions): TreeDrag {
  // The newest options, read by listeners that live longer than one render.
  const latest = useRef(options);
  latest.current = options;

  const gesture = useRef<GestureState>(IDLE);
  const active = useRef<Active | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const openTimer = useRef<{ key: string; timer: ReturnType<typeof setTimeout> } | undefined>(
    undefined,
  );
  const frame = useRef(0);
  const ghost = useRef<HTMLDivElement>(null);
  const swallow = useRef(false);
  const detach = useRef<(() => void) | null>(null);

  const [armedKey, setArmedKey] = useState<string | null>(null);
  const [view, setView] = useState<DragView | null>(null);

  const placeGhost = useCallback((x: number, y: number) => {
    const element = ghost.current;
    if (!element) return;
    // Beside a mouse pointer; above a finger, which would hide it.
    const below = gesture.current.phase === "dragging" && gesture.current.pointer === "mouse";
    element.style.transform = below
      ? `translate(${x + 14}px, ${y + 12}px)`
      : `translate(${x - 24}px, ${y - 72}px)`;
  }, []);

  const describe = useCallback((now: Active): DragView => {
    const { target, check, items, overKey } = now;
    if (!target || !check) {
      return { items, overKey, placeKey: null, state: "none", hint: "" };
    }
    const where = latest.current.placeName(target.place);
    const { placeKey } = target;
    if (!check.ok) return { items, overKey, placeKey, state: "refused", hint: check.reason };
    if (check.moves === 0) return { items, overKey, placeKey, state: "here", hint: `In ${where}` };
    return { items, overKey, placeKey, state: "into", hint: `To ${where}` };
  }, []);

  const stopOpenTimer = useCallback(() => {
    if (openTimer.current) clearTimeout(openTimer.current.timer);
    openTimer.current = undefined;
  }, []);

  /** Looks at what is under the pointer; draws again only when that changed. */
  const look = useCallback(() => {
    const now = active.current;
    if (!now) return;
    const { tree, targetOf, check } = latest.current;
    const under = document.elementFromPoint(now.x, now.y);
    const row =
      under && tree.current?.contains(under)
        ? under.closest<HTMLElement>("[role=treeitem][data-key], [data-drop-tail][data-key]")
        : null;
    const key = row?.dataset.key ?? null;
    if (key === now.overKey) return;
    now.overKey = key;
    const target = key === null ? null : targetOf(key, now.items);
    const sameTarget = target?.placeKey === now.target?.placeKey;
    now.target = target;
    if (!sameTarget) now.check = target ? check(now.items, target.place) : null;
    // A folded folder held under the pointer opens, so the drag can go on inside it.
    stopOpenTimer();
    if (key !== null && target?.folded) {
      openTimer.current = {
        key,
        timer: setTimeout(() => {
          openTimer.current = undefined;
          latest.current.unfold(key);
          // Its rows come in under the pointer: look again once they are drawn.
          requestAnimationFrame(() => {
            if (active.current) active.current.overKey = null;
            look();
          });
        }, TREE_DRAG_OPEN_MS),
      };
    }
    const next = describe(now);
    setView(next);
    document.documentElement.dataset.treeDrag = next.state;
  }, [describe, stopOpenTimer]);

  /** Scrolls the list while the pointer is near its top or bottom edge, a step a frame. */
  const scrollFrame = useCallback(() => {
    frame.current = 0;
    const now = active.current;
    const list = latest.current.tree.current;
    if (!now || !list) return;
    const scroller = scrollerOf(list);
    const box = list.getBoundingClientRect();
    const view = scroller?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
    // Only towards rows that are out of sight. The rows end where the empty space under them
    // begins (D-048): scrolling that into view would carry the last row away from the pointer.
    const rowsBottom =
      list.querySelector<HTMLElement>("[data-drop-tail]")?.getBoundingClientRect().top ??
      box.bottom;
    const top = box.top < view.top - 1 ? view.top : null;
    const bottom = rowsBottom > view.bottom + 1 ? view.bottom : null;
    const step = autoScrollStep(now.y, top, bottom, TREE_DRAG_EDGE_PX, TREE_DRAG_SCROLL_PX);
    if (step !== 0) {
      if (scroller) scroller.scrollTop += step;
      else window.scrollBy(0, step);
      now.overKey = null;
      look();
    }
    frame.current = requestAnimationFrame(scrollFrame);
  }, [look]);

  const finish = useCallback(() => {
    if (holdTimer.current !== undefined) clearTimeout(holdTimer.current);
    holdTimer.current = undefined;
    stopOpenTimer();
    if (frame.current !== 0) cancelAnimationFrame(frame.current);
    frame.current = 0;
    active.current = null;
    gesture.current = IDLE;
    detach.current?.();
    detach.current = null;
    delete document.documentElement.dataset.treeDrag;
    setArmedKey(null);
    setView(null);
  }, [stopOpenTimer]);

  const act = useCallback(
    (effect: GestureEffect, state: GestureState) => {
      switch (effect) {
        case "none":
        case "wait":
          return;
        case "arm":
          if (state.phase === "armed") setArmedKey(state.key);
          return;
        case "start": {
          if (state.phase !== "dragging") return;
          const items = latest.current.itemsFor(state.key);
          if (!items || items.length === 0) {
            finish();
            return;
          }
          swallow.current = true;
          latest.current.onStart();
          if (holdTimer.current !== undefined) clearTimeout(holdTimer.current);
          holdTimer.current = undefined;
          setArmedKey(null);
          active.current = {
            items,
            overKey: null,
            target: null,
            check: null,
            x: state.at.x,
            y: state.at.y,
          };
          look();
          // The ghost is drawn by the next render; place it as soon as it is there.
          requestAnimationFrame(() => placeGhost(state.at.x, state.at.y));
          frame.current = requestAnimationFrame(scrollFrame);
          return;
        }
        case "follow": {
          const now = active.current;
          if (!now || state.phase !== "dragging") return;
          now.x = state.at.x;
          now.y = state.at.y;
          placeGhost(now.x, now.y);
          look();
          return;
        }
        case "drop": {
          const now = active.current;
          if (now) {
            look();
            const { target, check, items } = now;
            if (target && check) {
              if (!check.ok) latest.current.onRefused(check.reason);
              else if (check.moves > 0) latest.current.onDrop(items, target.place);
            }
          }
          finish();
          return;
        }
        case "end":
          finish();
          return;
      }
    },
    [finish, look, placeGhost, scrollFrame],
  );

  const feed = useCallback(
    (input: GestureInput) => {
      const before = gesture.current;
      const { state, effect } = gestureStep(before, input, LIMITS);
      gesture.current = state;
      act(effect, state);
    },
    [act],
  );

  /** Listens on the window from the press until the gesture is over. */
  const attach = useCallback(() => {
    const busy = () => gesture.current.phase === "armed" || gesture.current.phase === "dragging";
    const onMove = (event: PointerEvent) => {
      if (busy()) event.stopPropagation();
      feed({ type: "move", pointerId: event.pointerId, x: event.clientX, y: event.clientY });
    };
    const onUp = (event: PointerEvent) => {
      if (gesture.current.phase === "dragging") event.stopPropagation();
      feed({ type: "up", pointerId: event.pointerId, x: event.clientX, y: event.clientY });
    };
    const onCancel = (event: PointerEvent) => {
      const current = gesture.current;
      if (current.phase !== "idle" && event.pointerId === current.pointerId) {
        feed({ type: "cancel" });
      }
    };
    const onDown = (event: PointerEvent) => {
      // A second finger, or another button: the gesture is off.
      const current = gesture.current;
      if (current.phase !== "idle" && event.pointerId !== current.pointerId) {
        if (busy()) event.stopPropagation();
        feed({
          type: "down",
          pointerId: event.pointerId,
          pointer: gesturePointer(event.pointerType),
          key: null,
          x: event.clientX,
          y: event.clientY,
          primary: event.isPrimary,
        });
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || gesture.current.phase !== "dragging") return;
      event.preventDefault();
      event.stopPropagation();
      feed({ type: "cancel" });
    };
    const onBlur = (event: Event) => {
      if (event.target === window) feed({ type: "cancel" });
    };
    // The page must not scroll under a finger that holds a row: iPad Safari would end the
    // gesture with pointercancel. Only once the row is armed; before that a move is a scroll.
    const onTouchMove = (event: TouchEvent) => {
      if (busy() && event.cancelable) event.preventDefault();
    };
    const capture = { capture: true } as const;
    window.addEventListener("pointermove", onMove, capture);
    window.addEventListener("pointerup", onUp, capture);
    window.addEventListener("pointercancel", onCancel, capture);
    window.addEventListener("pointerdown", onDown, capture);
    window.addEventListener("keydown", onKey, capture);
    window.addEventListener("blur", onBlur, capture);
    window.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
    detach.current = () => {
      window.removeEventListener("pointermove", onMove, capture);
      window.removeEventListener("pointerup", onUp, capture);
      window.removeEventListener("pointercancel", onCancel, capture);
      window.removeEventListener("pointerdown", onDown, capture);
      window.removeEventListener("keydown", onKey, capture);
      window.removeEventListener("blur", onBlur, capture);
      window.removeEventListener("touchmove", onTouchMove, capture);
    };
  }, [feed]);

  // A blocking touchmove listener on the list from the start, so the browser knows before the
  // finger moves that it may have to hold the scroll back (Chrome decides at touchstart).
  useEffect(() => {
    const list = options.tree.current;
    if (!list) return;
    const hold = (event: TouchEvent) => {
      const phase = gesture.current.phase;
      if ((phase === "armed" || phase === "dragging") && event.cancelable) event.preventDefault();
    };
    list.addEventListener("touchmove", hold, { passive: false });
    return () => list.removeEventListener("touchmove", hold);
  }, [options.tree]);

  // Nothing is left behind when the Explorer goes in the middle of a drag.
  useEffect(() => finish, [finish]);

  const onRowPointerDown = useCallback(
    (event: ReactPointerEvent, key: string | null) => {
      swallow.current = false;
      if (gesture.current.phase !== "idle") return;
      const pointer = gesturePointer(event.pointerType);
      feed({
        type: "down",
        pointerId: event.pointerId,
        pointer,
        key,
        x: event.clientX,
        y: event.clientY,
        primary: event.isPrimary && event.button === 0,
      });
      if (gesture.current.phase === "idle") return;
      attach();
      if (pointer !== "mouse") {
        holdTimer.current = setTimeout(() => {
          holdTimer.current = undefined;
          feed({ type: "hold" });
        }, LIMITS.holdMs);
      }
    },
    [attach, feed],
  );

  const takeClick = useCallback(() => {
    const taken = swallow.current;
    swallow.current = false;
    return taken;
  }, []);

  let ghostNode: ReactNode = null;
  if (view) {
    const [only] = view.items;
    const title =
      view.items.length === 1 && only ? latest.current.nameOf(only) : describeItems(view.items);
    const icon = view.items.length > 1 ? "move" : only?.kind === "folder" ? "folder" : "board";
    ghostNode = (
      <div
        ref={ghost}
        className="tb-explorer-ghost"
        data-testid="tree-drag-ghost"
        data-state={view.state}
        role="status"
        aria-live="polite"
      >
        <span className="tb-explorer-ghost__title">
          <span className="tb-explorer-ghost__icon">
            <Icon name={icon} />
          </span>
          <span data-testid="tree-drag-title">{title}</span>
        </span>
        {view.hint !== "" ? (
          <span className="tb-explorer-ghost__hint" data-testid="tree-drag-hint">
            {view.state === "refused" ? "Not allowed: " : ""}
            {view.hint}
          </span>
        ) : null}
      </div>
    );
  }

  return { onRowPointerDown, armedKey, view, ghost: ghostNode, takeClick };
}

/**
 * Files dragged over the Explorer from outside the browser (TREE-10): the project or folder
 * under them is drawn as the target, and a folded one opens after a while, as for a drag inside
 * the tree. The drop itself is taken by the app's window listener (useDroppedFiles, D-023), which
 * reads the place from the row's `data-drop-*` attributes. Returns the target's row key.
 */
export function useFileDropTarget(
  tree: RefObject<HTMLElement | null>,
  targetOf: (key: string) => DropTarget | null,
  unfold: (key: string) => void,
): string | null {
  const latest = useRef({ targetOf, unfold });
  latest.current = { targetOf, unfold };
  const [placeKey, setPlaceKey] = useState<string | null>(null);

  useEffect(() => {
    const list = tree.current;
    if (!list) return;
    let over: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      clearTimeout(timer);
      timer = undefined;
      over = null;
      setPlaceKey(null);
    };
    const onOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      const row =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[role=treeitem][data-key]")
          : null;
      const key = row?.dataset.key ?? null;
      if (key === over) return;
      over = key;
      clearTimeout(timer);
      timer = undefined;
      const target = key === null ? null : latest.current.targetOf(key);
      setPlaceKey(target?.placeKey ?? null);
      if (key !== null && target?.folded) {
        timer = setTimeout(() => latest.current.unfold(key), TREE_DRAG_OPEN_MS);
      }
    };
    const onLeave = (event: DragEvent) => {
      if (!(event.relatedTarget instanceof Node) || !list.contains(event.relatedTarget)) clear();
    };
    list.addEventListener("dragover", onOver);
    list.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", clear, { capture: true });
    window.addEventListener("dragend", clear, { capture: true });
    return () => {
      clearTimeout(timer);
      list.removeEventListener("dragover", onOver);
      list.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", clear, { capture: true });
      window.removeEventListener("dragend", clear, { capture: true });
    };
  }, [tree]);

  return placeKey;
}
