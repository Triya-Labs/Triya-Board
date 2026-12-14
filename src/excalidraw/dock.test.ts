import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOCK_MEMORY,
  DOCK_SIDEBAR,
  DOCK_TABS,
  dockMode,
  dockTabLabel,
  dockTabOf,
  parseDockMemory,
  sidebarTab,
} from "./dock";

describe("dock tabs", () => {
  it("maps every tab to a sidebar tab and back", () => {
    for (const tab of DOCK_TABS) expect(dockTabOf(sidebarTab(tab))).toBe(tab);
  });

  it("keeps Excalidraw's own name for Find", () => {
    expect(sidebarTab("search")).toBe("search");
  });

  it("does not claim a sidebar tab that is not the dock's", () => {
    expect(dockTabOf("library")).toBeUndefined();
    expect(dockTabOf(undefined)).toBeUndefined();
  });

  it("labels tabs as the dock and the menus show them", () => {
    expect(dockTabLabel("library")).toBe("Library");
    expect(dockTabLabel("sheets")).toBe("Sheets");
    expect(dockTabLabel("sheets", 0)).toBe("Sheets (0)");
    expect(dockTabLabel("sheets", 3)).toBe("Sheets (3)");
    expect(dockTabLabel("revisions", 2)).toBe("Revisions");
    expect(dockTabLabel("search")).toBe("Find");
  });
});

describe("dockMode", () => {
  const sheets = { name: DOCK_SIDEBAR, tab: sidebarTab("sheets") };
  const find = { name: DOCK_SIDEBAR, tab: sidebarTab("search") };

  it("is closed when no sidebar or another sidebar is open", () => {
    expect(dockMode(null, true, 2000, 1229)).toBe("closed");
    expect(dockMode(undefined, false, 2000, 1229)).toBe("closed");
    expect(dockMode({ name: "other" }, true, 2000, 1229)).toBe("closed");
  });

  it("lies over the canvas when not pinned", () => {
    expect(dockMode(sheets, false, 2000, 1229)).toBe("overlay");
  });

  it("sits beside the canvas when pinned and the canvas is wide enough", () => {
    expect(dockMode(sheets, true, 1440, 1229)).toBe("docked");
  });

  it("lies over a canvas too narrow to dock, even pinned", () => {
    expect(dockMode(sheets, true, 1229, 1229)).toBe("overlay");
    expect(dockMode(sheets, true, 1180, 1229)).toBe("overlay");
  });

  it("docks Find as Excalidraw does, pinned or not", () => {
    expect(dockMode(find, false, 1440, 1229)).toBe("docked");
    expect(dockMode(find, false, 1024, 1229)).toBe("overlay");
  });
});

describe("parseDockMemory", () => {
  it("gives the default for anything unknown", () => {
    expect(parseDockMemory(undefined)).toEqual(DEFAULT_DOCK_MEMORY);
    expect(parseDockMemory(null)).toEqual(DEFAULT_DOCK_MEMORY);
    expect(parseDockMemory("sheets")).toEqual(DEFAULT_DOCK_MEMORY);
    expect(parseDockMemory({ tab: "nonsense", pinned: "yes" })).toEqual(DEFAULT_DOCK_MEMORY);
  });

  it("keeps a known tab and a true pin", () => {
    expect(parseDockMemory({ tab: "revisions", pinned: true })).toEqual({
      tab: "revisions",
      pinned: true,
    });
    expect(parseDockMemory({ tab: "search" })).toEqual({ tab: "search", pinned: false });
  });
});
