/**
 * When a press on an Explorer row becomes a drag (TREE-9, REDESIGN.md §6.2), as a pure state
 * machine: the component feeds it pointer events and a timer, and acts on what comes back. Pointer
 * events, not the HTML drag API, so a mouse, a finger and a pencil behave the same on iPad Safari.
 *
 * - A mouse drag starts once the pointer has moved `mousePx` with the main button down.
 * - A finger or a pencil first holds still for `holdMs` (a long press): the row is then "armed".
 *   Moving further than `slopPx` before that is a scroll, and the press is let go. Once armed,
 *   moving further than `slopPx` starts the drag.
 * - A second pointer (a second finger: a pinch or a two-finger scroll), Esc, a lost pointer or
 *   the window losing focus cancel, at any stage.
 */

export type GesturePointer = "mouse" | "touch" | "pen";

export interface GestureLimits {
  /** How far a mouse moves with its button down before a drag starts. */
  readonly mousePx: number;
  /** How long a finger or pencil holds still before the row can be dragged. */
  readonly holdMs: number;
  /** How far a finger or pencil may wander and still count as holding still. */
  readonly slopPx: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

export type GestureState =
  | { readonly phase: "idle" }
  | {
      /** Down on a row; not a drag yet. */
      readonly phase: "pressed";
      readonly pointerId: number;
      readonly pointer: GesturePointer;
      readonly key: string;
      readonly start: Point;
    }
  | {
      /** A finger or pencil held still long enough: the next move starts the drag. */
      readonly phase: "armed";
      readonly pointerId: number;
      readonly pointer: GesturePointer;
      readonly key: string;
      readonly start: Point;
    }
  | {
      readonly phase: "dragging";
      readonly pointerId: number;
      readonly pointer: GesturePointer;
      readonly key: string;
      readonly at: Point;
    };

export type GestureInput =
  | {
      readonly type: "down";
      readonly pointerId: number;
      readonly pointer: GesturePointer;
      /** The row pressed, or null when the press is not on a row that can be dragged. */
      readonly key: string | null;
      readonly x: number;
      readonly y: number;
      /** The main button (a mouse's left one, or any touch or pencil contact). */
      readonly primary: boolean;
    }
  | { readonly type: "move"; readonly pointerId: number; readonly x: number; readonly y: number }
  /** The hold timer, started when a finger or pencil went down, ran out. */
  | { readonly type: "hold" }
  | { readonly type: "up"; readonly pointerId: number; readonly x: number; readonly y: number }
  /** Esc, `pointercancel`, the window losing focus, the row going away. */
  | { readonly type: "cancel" };

/** What the component does next, besides keeping the new state. */
export type GestureEffect =
  | "none"
  /** Start the hold timer (a finger or pencil went down on a row). */
  | "wait"
  /** The row can now be dragged: show it lifted, and stop the list scrolling under the finger. */
  | "arm"
  /** The drag began: show the ghost. */
  | "start"
  /** The pointer moved during the drag: follow it. */
  | "follow"
  /** Dropped: carry out the move to where the pointer is. */
  | "drop"
  /** Over, with nothing done: a cancel, or a press that never became a drag. */
  | "end";

export interface GestureStep {
  readonly state: GestureState;
  readonly effect: GestureEffect;
}

export const IDLE: GestureState = { phase: "idle" };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The next state of a press on a row, and what to do about it. */
export function gestureStep(
  state: GestureState,
  input: GestureInput,
  limits: GestureLimits,
): GestureStep {
  switch (input.type) {
    case "down": {
      // Another pointer while one is down: a second finger. It ends whatever was going on.
      if (state.phase !== "idle") {
        return { state: IDLE, effect: "end" };
      }
      if (input.key === null || !input.primary) return { state: IDLE, effect: "none" };
      const pressed: GestureState = {
        phase: "pressed",
        pointerId: input.pointerId,
        pointer: input.pointer,
        key: input.key,
        start: { x: input.x, y: input.y },
      };
      return { state: pressed, effect: input.pointer === "mouse" ? "none" : "wait" };
    }
    case "hold": {
      if (state.phase !== "pressed" || state.pointer === "mouse") return { state, effect: "none" };
      return { state: { ...state, phase: "armed" }, effect: "arm" };
    }
    case "move": {
      if (state.phase === "idle" || input.pointerId !== state.pointerId) {
        return { state, effect: "none" };
      }
      const at = { x: input.x, y: input.y };
      if (state.phase === "dragging") {
        return { state: { ...state, at }, effect: "follow" };
      }
      const moved = distance(state.start, at);
      if (state.phase === "pressed") {
        if (state.pointer === "mouse") {
          if (moved < limits.mousePx) return { state, effect: "none" };
          return { state: dragging(state, at), effect: "start" };
        }
        // A finger that moves before the hold is over is scrolling the list.
        if (moved > limits.slopPx) return { state: IDLE, effect: "end" };
        return { state, effect: "none" };
      }
      // Armed: the first real move lifts the row off.
      if (moved <= limits.slopPx) return { state, effect: "none" };
      return { state: dragging(state, at), effect: "start" };
    }
    case "up": {
      if (state.phase === "idle" || input.pointerId !== state.pointerId) {
        return { state, effect: "none" };
      }
      if (state.phase === "dragging") {
        return { state: IDLE, effect: "drop" };
      }
      return { state: IDLE, effect: "end" };
    }
    case "cancel":
      return { state: IDLE, effect: state.phase === "idle" ? "none" : "end" };
  }
}

function dragging(
  state: Extract<GestureState, { phase: "pressed" | "armed" }>,
  at: Point,
): GestureState {
  return {
    phase: "dragging",
    pointerId: state.pointerId,
    pointer: state.pointer,
    key: state.key,
    at,
  };
}

/** A pointer type as the browser names it, narrowed; an unknown one behaves like a finger. */
export function gesturePointer(type: string): GesturePointer {
  return type === "mouse" ? "mouse" : type === "pen" ? "pen" : "touch";
}

/**
 * How far the list scrolls in one frame with the pointer at `y`: nothing unless it is within
 * `edge` pixels of the top or bottom of the window onto the list, faster the closer to that edge,
 * `most` at the edge or beyond it. Negative is up. `top` and `bottom` are the window's edges, or
 * null where the list does not go on past them (a short list, or one scrolled to its end), so a
 * drop on the last row of a short tree does not scroll the page under the pointer.
 */
export function autoScrollStep(
  y: number,
  top: number | null,
  bottom: number | null,
  edge: number,
  most: number,
): number {
  if (top !== null && bottom !== null && bottom - top < edge * 2) return 0;
  if (top !== null && y < top + edge) {
    return -Math.ceil(most * Math.min(1, (top + edge - y) / edge));
  }
  if (bottom !== null && y > bottom - edge) {
    return Math.ceil(most * Math.min(1, (y - (bottom - edge)) / edge));
  }
  return 0;
}
