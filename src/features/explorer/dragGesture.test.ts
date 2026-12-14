import { describe, expect, it } from "vitest";
import { LONG_PRESS_SLOP_PX, TREE_DRAG_HOLD_MS, TREE_DRAG_MOUSE_PX } from "@/core/limits";
import type { GestureInput, GesturePointer, GestureState } from "./dragGesture";
import { autoScrollStep, gesturePointer, gestureStep, IDLE } from "./dragGesture";

const LIMITS = {
  mousePx: TREE_DRAG_MOUSE_PX,
  holdMs: TREE_DRAG_HOLD_MS,
  slopPx: LONG_PRESS_SLOP_PX,
};

/** Runs inputs through the machine and lists the effects, with the state at the end. */
function run(inputs: readonly GestureInput[], from: GestureState = IDLE) {
  let state = from;
  const effects: string[] = [];
  for (const input of inputs) {
    const step = gestureStep(state, input, LIMITS);
    state = step.state;
    effects.push(step.effect);
  }
  return { state, effects };
}

const down = (pointer: GesturePointer, key: string | null = "board:a", pointerId = 1) =>
  ({ type: "down", pointerId, pointer, key, x: 100, y: 100, primary: true }) as const;
const move = (dx: number, dy = 0, pointerId = 1) =>
  ({ type: "move", pointerId, x: 100 + dx, y: 100 + dy }) as const;
const up = (pointerId = 1) => ({ type: "up", pointerId, x: 0, y: 0 }) as const;
const hold = { type: "hold" } as const;
const cancel = { type: "cancel" } as const;

describe("a mouse drag (TREE-9)", () => {
  it("starts once the pointer has moved the threshold, then follows and drops", () => {
    const { state, effects } = run([
      down("mouse"),
      move(TREE_DRAG_MOUSE_PX - 1),
      move(TREE_DRAG_MOUSE_PX),
      move(40, 30),
      up(),
    ]);
    expect(effects).toEqual(["none", "none", "start", "follow", "drop"]);
    expect(state).toEqual(IDLE);
  });

  it("a press that moves less than the threshold stays a click", () => {
    expect(run([down("mouse"), move(3, 2), up()]).effects).toEqual(["none", "none", "end"]);
  });

  it("needs no hold, and the hold timer does nothing to a mouse", () => {
    const { state, effects } = run([down("mouse"), hold]);
    expect(effects).toEqual(["none", "none"]);
    expect(state.phase).toBe("pressed");
  });

  it("ignores another button and a press beside the rows", () => {
    expect(gestureStep(IDLE, { ...down("mouse"), primary: false }, LIMITS)).toEqual({
      state: IDLE,
      effect: "none",
    });
    expect(gestureStep(IDLE, down("mouse", null), LIMITS)).toEqual({
      state: IDLE,
      effect: "none",
    });
  });

  it("follows only its own pointer", () => {
    const { state, effects } = run([down("mouse"), move(20), move(60, 0, 9), up(9)]);
    expect(effects).toEqual(["none", "start", "none", "none"]);
    expect(state).toMatchObject({ phase: "dragging", at: { x: 120, y: 100 } });
  });
});

describe("a finger or pencil drag (TREE-9)", () => {
  for (const pointer of ["touch", "pen"] as const) {
    it(`${pointer}: holds still, is armed, and the first move past the slop starts the drag`, () => {
      const { state, effects } = run([
        down(pointer),
        move(LONG_PRESS_SLOP_PX),
        hold,
        move(LONG_PRESS_SLOP_PX),
        move(LONG_PRESS_SLOP_PX + 1),
        move(0, 80),
        up(),
      ]);
      expect(effects).toEqual(["wait", "none", "arm", "none", "start", "follow", "drop"]);
      expect(state).toEqual(IDLE);
    });
  }

  it("a finger that moves before the hold is over scrolls the list: no drag", () => {
    const { state, effects } = run([
      down("touch"),
      move(0, LONG_PRESS_SLOP_PX + 1),
      hold,
      move(0, 80),
    ]);
    expect(effects).toEqual(["wait", "end", "none", "none"]);
    expect(state).toEqual(IDLE);
  });

  it("held and let go without moving is no drag (the row menu is the long press's)", () => {
    expect(run([down("touch"), hold, up()]).effects).toEqual(["wait", "arm", "end"]);
  });

  it("an unknown pointer type behaves like a finger", () => {
    expect(gesturePointer("mouse")).toBe("mouse");
    expect(gesturePointer("pen")).toBe("pen");
    expect(gesturePointer("touch")).toBe("touch");
    expect(gesturePointer("")).toBe("touch");
  });
});

describe("cancelling (TREE-9)", () => {
  const dragging = run([down("touch"), hold, move(30)]).state;

  it("Esc, a lost pointer or the window losing focus end a drag with nothing done", () => {
    expect(dragging.phase).toBe("dragging");
    expect(gestureStep(dragging, cancel, LIMITS)).toEqual({ state: IDLE, effect: "end" });
  });

  it("a second finger ends a drag, an armed row and a press", () => {
    for (const from of [dragging, run([down("touch"), hold]).state, run([down("touch")]).state]) {
      expect(gestureStep(from, down("touch", "board:b", 2), LIMITS)).toEqual({
        state: IDLE,
        effect: "end",
      });
    }
  });

  it("a cancel with nothing going on does nothing", () => {
    expect(gestureStep(IDLE, cancel, LIMITS)).toEqual({ state: IDLE, effect: "none" });
    expect(gestureStep(IDLE, up(), LIMITS)).toEqual({ state: IDLE, effect: "none" });
    expect(gestureStep(IDLE, move(50), LIMITS)).toEqual({ state: IDLE, effect: "none" });
  });

  it("a pointer let go that is not the dragging one changes nothing", () => {
    expect(gestureStep(dragging, up(5), LIMITS)).toEqual({ state: dragging, effect: "none" });
  });
});

describe("scrolling near the list's edges (TREE-9)", () => {
  const step = (y: number) => autoScrollStep(y, 100, 700, 48, 18);

  it("does nothing in the middle, and more the closer to an edge", () => {
    expect(step(400)).toBe(0);
    expect(step(148)).toBe(0);
    expect(step(652)).toBe(0);
    expect(step(124)).toBe(-9);
    expect(step(676)).toBe(9);
    expect(step(100)).toBe(-18);
    expect(step(700)).toBe(18);
  });

  it("goes no faster beyond the edge, and not at all in a window too short to have a middle", () => {
    expect(step(0)).toBe(-18);
    expect(step(2000)).toBe(18);
    expect(autoScrollStep(110, 100, 180, 48, 18)).toBe(0);
  });

  it("scrolls only towards rows out of sight", () => {
    // The list ends inside the window: its last rows are no edge.
    expect(autoScrollStep(690, 100, null, 48, 18)).toBe(0);
    expect(autoScrollStep(110, 100, null, 48, 18)).toBe(-15);
    // The list starts inside the window.
    expect(autoScrollStep(110, null, 700, 48, 18)).toBe(0);
    expect(autoScrollStep(690, null, 700, 48, 18)).toBe(15);
    expect(autoScrollStep(400, null, null, 48, 18)).toBe(0);
  });
});
