import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LONG_PRESS_MS, NAME_MAX_LENGTH } from "@/core/limits";
import { initialFocusTarget, wrapTarget } from "./focus";
import { LongPress } from "./longPress";
import { checkName } from "./names";
import { placePopover } from "./place";
import { moveIndex, rovingKey } from "./roving";

describe("roving focus (menus, tabs, radio groups)", () => {
  it("maps keys by orientation", () => {
    expect(rovingKey("ArrowDown", "vertical")).toBe("next");
    expect(rovingKey("ArrowRight", "vertical")).toBeNull();
    expect(rovingKey("ArrowRight", "horizontal")).toBe("next");
    expect(rovingKey("ArrowUp", "both")).toBe("previous");
    expect(rovingKey("Home", "horizontal")).toBe("first");
    expect(rovingKey("End", "vertical")).toBe("last");
    expect(rovingKey("a", "both")).toBeNull();
  });

  it("moves, wraps round and skips what cannot be chosen", () => {
    const disabled = (i: number) => i === 1 || i === 3;
    expect(moveIndex(0, 4, "next", disabled)).toBe(2);
    expect(moveIndex(2, 4, "next", disabled)).toBe(0);
    expect(moveIndex(0, 4, "previous", disabled)).toBe(2);
    expect(moveIndex(-1, 4, "next")).toBe(0);
    expect(moveIndex(-1, 4, "previous")).toBe(3);
    expect(moveIndex(2, 4, "first", disabled)).toBe(0);
    expect(moveIndex(0, 4, "last", disabled)).toBe(2);
    expect(moveIndex(0, 3, "next", () => true)).toBe(-1);
    expect(moveIndex(0, 0, "next")).toBe(-1);
  });
});

describe("popover placement", () => {
  const viewport = { width: 1024, height: 768 };
  const size = { width: 240, height: 300 };

  it("goes below its button, lined up with its start", () => {
    expect(placePopover({ left: 100, top: 20, width: 36, height: 36 }, size, viewport)).toEqual({
      kind: "anchored",
      left: 100,
      top: 60,
      side: "below",
    });
  });

  it("goes above when there is no room below, and lines up with the end when asked", () => {
    const placed = placePopover(
      { left: 900, top: 700, width: 36, height: 36 },
      size,
      viewport,
      "end",
    );
    expect(placed).toEqual({ kind: "anchored", left: 696, top: 396, side: "above" });
  });

  it("stays inside the window", () => {
    const placed = placePopover({ left: 1000, top: 20, width: 20, height: 20 }, size, viewport);
    expect(placed.kind === "anchored" && placed.left).toBe(1024 - 8 - 240);
  });

  it("becomes a sheet when it fits neither way", () => {
    expect(
      placePopover(
        { left: 10, top: 300, width: 36, height: 36 },
        { width: 240, height: 500 },
        viewport,
      ),
    ).toEqual({
      kind: "sheet",
    });
    expect(
      placePopover(
        { left: 10, top: 10, width: 36, height: 36 },
        { width: 1100, height: 100 },
        viewport,
      ),
    ).toEqual({
      kind: "sheet",
    });
  });
});

describe("inline names", () => {
  it("trims and keeps a good name", () => {
    expect(checkName("  Site plan ")).toEqual({ ok: true, name: "Site plan" });
  });

  it("refuses an empty name, control characters and a name that is too long", () => {
    expect(checkName("   ").ok).toBe(false);
    expect(checkName("a\u0007b").ok).toBe(false);
    expect(checkName("x".repeat(NAME_MAX_LENGTH)).ok).toBe(true);
    expect(checkName("x".repeat(NAME_MAX_LENGTH + 1))).toEqual({
      ok: false,
      reason: `A name can be at most ${NAME_MAX_LENGTH} characters long.`,
    });
  });
});

describe("long press (tooltips by touch)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("fires after the delay when the pointer stays put", () => {
    const fired = vi.fn();
    const press = new LongPress(fired);
    press.down(10, 10);
    press.move(13, 14);
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(fired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fired).toHaveBeenCalledOnce();
  });

  it("does not fire when the pointer moves away or lifts", () => {
    const fired = vi.fn();
    const press = new LongPress(fired);
    press.down(10, 10);
    press.move(30, 10);
    press.down(10, 10);
    press.cancel();
    vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    expect(fired).not.toHaveBeenCalled();
  });
});

/** Just enough of an element for the focus rules. */
function fake(name: string, extra: Partial<{ disabled: boolean }> = {}) {
  return {
    name,
    disabled: extra.disabled ?? false,
    closest: () => null,
    getAttribute: () => null,
  } as unknown as HTMLElement;
}

function root(found: Record<string, HTMLElement | null>, all: HTMLElement[]): ParentNode {
  return {
    querySelector: (selector: string) => found[selector] ?? null,
    querySelectorAll: () => all,
  } as unknown as ParentNode;
}

describe("dialog focus (UI-14)", () => {
  const heading = fake("heading");
  const close = fake("close");

  it("starts at the marked control, then the primary button", () => {
    const marked = fake("name field");
    const submit = fake("submit");
    expect(
      initialFocusTarget(root({ "[data-autofocus]": marked, "button[type=submit]": submit }, []), {
        heading,
      }),
    ).toBe(marked);
    expect(initialFocusTarget(root({ "button[type=submit]": submit }, []), { heading })).toBe(
      submit,
    );
  });

  it("skips a disabled primary button for the first control other than the ×", () => {
    const submit = fake("submit", { disabled: true });
    const cancel = fake("cancel");
    expect(
      initialFocusTarget(root({ "button[type=submit]": submit }, [close, cancel]), {
        heading,
        skip: close,
      }),
    ).toBe(cancel);
  });

  it("falls back to the heading when every control is disabled, so Escape still reaches it", () => {
    const submit = fake("submit", { disabled: true });
    expect(
      initialFocusTarget(root({ "button[type=submit]": submit }, [close]), {
        heading,
        skip: close,
      }),
    ).toBe(heading);
  });

  it("wraps Tab and Shift+Tab around the ends", () => {
    const [a, b, c] = [fake("a"), fake("b"), fake("c")];
    expect(wrapTarget([a, b, c], c, false)).toBe(a);
    expect(wrapTarget([a, b, c], a, true)).toBe(c);
    expect(wrapTarget([a, b, c], b, false)).toBeNull();
    expect(wrapTarget([a, b, c], heading, false)).toBe(a);
    expect(wrapTarget([a, b, c], heading, true)).toBe(c);
    expect(wrapTarget([], a, false)).toBeNull();
  });
});
