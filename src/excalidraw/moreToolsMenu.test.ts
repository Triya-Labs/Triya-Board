import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasMenuItem } from "./BoardCanvas";
import { closeMoreTools, moreToolsItems, watchMoreTools } from "./moreToolsMenu";

const item = (id: string, moreTools?: boolean): CanvasMenuItem => ({
  id,
  label: id,
  group: "insert",
  icon: "insert-pdf",
  ...(moreTools === undefined ? {} : { moreTools }),
  onSelect: () => undefined,
});

describe("moreToolsItems", () => {
  it("keeps only the items marked for More tools, in their order", () => {
    const items = [item("sheets"), item("insert-pdf", true), item("home", false), item("b", true)];
    expect(moreToolsItems(items).map((entry) => entry.id)).toEqual(["insert-pdf", "b"]);
  });

  it("offers nothing without items", () => {
    expect(moreToolsItems(undefined)).toEqual([]);
    expect(moreToolsItems([item("home")])).toEqual([]);
  });
});

/**
 * Just enough of the DOM for the watch: the toolbar's row holds Excalidraw's More tools button
 * and, while the menu is open, the menu's list.
 */
class FakeElement extends EventTarget {
  parentNode: FakeElement | null = null;
  readonly children: FakeElement[] = [];
  focused = false;
  clicks = 0;
  constructor(readonly className: string) {
    super();
  }
  append(child: FakeElement): void {
    child.parentNode = this;
    this.children.push(child);
  }
  remove(child: FakeElement): void {
    this.children.splice(this.children.indexOf(child), 1);
    child.parentNode = null;
  }
  closest(selector: string): FakeElement | null {
    const name = selector.split(" ").at(-1)?.replace(".", "");
    for (let at: FakeElement | null = this; at; at = at.parentNode) {
      if (at.className === name) return at;
    }
    return null;
  }
  querySelector(selector: string): FakeElement | null {
    const name = selector.split(" ").at(-1)?.replace(".", "");
    for (const child of this.children) {
      if (child.className === name) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
  focus(): void {
    this.focused = true;
  }
  click(): void {
    this.clicks += 1;
  }
}

/** A MutationObserver that is told by the test when its row changed. */
const observers: { target: FakeElement | null; callback: () => void }[] = [];
class FakeObserver {
  readonly entry: { target: FakeElement | null; callback: () => void };
  constructor(callback: () => void) {
    this.entry = { target: null, callback };
    observers.push(this.entry);
  }
  observe(target: FakeElement): void {
    this.entry.target = target;
  }
  disconnect(): void {
    this.entry.target = null;
  }
}

function changed(row: FakeElement): void {
  for (const observer of observers) if (observer.target === row) observer.callback();
}

function toolbar() {
  vi.stubGlobal("Element", FakeElement);
  vi.stubGlobal("MutationObserver", FakeObserver);
  const root = new FakeElement("triya-canvas");
  const row = new FakeElement("row");
  const trigger = new FakeElement("App-toolbar__extra-tools-trigger");
  root.append(row);
  row.append(trigger);
  const menu = new FakeElement("App-toolbar__extra-tools-dropdown");
  const list = new FakeElement("dropdown-menu-container");
  menu.append(list);
  const click = (target: FakeElement) => {
    const event = new Event("click");
    Object.defineProperty(event, "target", { value: target });
    root.dispatchEvent(event);
  };
  const open = () => {
    row.append(menu);
    changed(row);
  };
  const close = () => {
    row.remove(menu);
    changed(row);
  };
  return { root, row, trigger, list, click, open, close };
}

const asHtml = (element: FakeElement) => element as unknown as HTMLElement;

describe("watchMoreTools", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    observers.length = 0;
  });

  it("reports the list as the menu opens and null as it closes", () => {
    const bar = toolbar();
    const seen: unknown[] = [];
    const stop = watchMoreTools(asHtml(bar.root), (list) => seen.push(list));
    expect(seen).toEqual([]);

    bar.click(bar.trigger);
    bar.open();
    expect(seen).toEqual([bar.list]);

    bar.click(bar.trigger);
    bar.close();
    expect(seen).toEqual([bar.list, null]);
    stop();
  });

  it("does not watch the toolbar until its button is clicked", () => {
    const bar = toolbar();
    const seen: unknown[] = [];
    const stop = watchMoreTools(asHtml(bar.root), (list) => seen.push(list));
    bar.click(bar.row);
    expect(observers.every((observer) => observer.target === null)).toBe(true);
    bar.open();
    expect(seen).toEqual([]);
    stop();
  });

  it("finds a menu that is already open", () => {
    const bar = toolbar();
    bar.open();
    const seen: unknown[] = [];
    const stop = watchMoreTools(asHtml(bar.root), (list) => seen.push(list));
    expect(seen).toEqual([bar.list]);
    stop();
  });

  it("stops hearing clicks and changes once stopped", () => {
    const bar = toolbar();
    const seen: unknown[] = [];
    const stop = watchMoreTools(asHtml(bar.root), (list) => seen.push(list));
    stop();
    bar.click(bar.trigger);
    bar.open();
    expect(seen).toEqual([]);
  });
});

describe("closeMoreTools", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    observers.length = 0;
  });

  it("closes an open menu with its own button and leaves the keyboard there", () => {
    const bar = toolbar();
    bar.open();
    closeMoreTools(asHtml(bar.root));
    expect(bar.trigger.clicks).toBe(1);
    expect(bar.trigger.focused).toBe(true);
  });

  it("leaves a closed menu closed", () => {
    const bar = toolbar();
    closeMoreTools(asHtml(bar.root));
    expect(bar.trigger.clicks).toBe(0);
  });
});
