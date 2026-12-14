# Phase 15 — The dock: Sheets and Library

**Goal.** One right-hand dock with one active view (Library, Sheets, Revisions, and Excalidraw's
own Find), docked beside the canvas when pinned and there is room, instead of floating panels
that cover each other and the annotation rail. The Sheets and Library tabs are re-laid-out so the
next step is obvious and nothing is cut off.

**Requirements.** UI-4 (right zone), UI-11, UI-12, UI-13, UI-14 (contents of the sheet and
library dialogs). See [REDESIGN.md](../REDESIGN.md) §4.2, §4.3, §5.3, §5.4.

**Depends on.** Phase 14. Runs in parallel with Phases 17 and 19.

**Read first.** REDESIGN.md. ARCHITECTURE §6.2, §6.3, §9, §10.5. DECISIONS D-026, D-028, D-033,
D-040. `src/features/sheets/`, `src/features/library/`, `src/pdf-insert/`, the sidebar part of
`src/excalidraw/ExcalidrawCanvas.tsx`.

**Owns.** The sidebar part of `src/excalidraw/ExcalidrawCanvas.tsx`, `src/features/sheets/`,
`src/features/library/`, `src/pdf-insert/` (UI only). Mounts today's Revisions panel as the
Revisions tab without changing its content (Phase 20 owns it).

## In scope

1. **The dock** (UI-11): Excalidraw's `DefaultSidebar` with tabs *Library*, *Sheets (n)*,
   *Revisions*, and Excalidraw's own Find on canvas where it lives in that sidebar. One body is
   visible at a time; each tab keeps its scroll, filter and selection when you switch. Pin uses
   the sidebar's public `docked`/`onDock` props: pinned and wide enough, the canvas narrows;
   otherwise an overlay with ×. Width 320–360 px. The last tab and the pin are remembered.
   Opening, closing or pinning never moves the drawing while a pointer is down.
2. **`--tb-dock-w`** follows the dock's real width when docked, so the rail sits 12 px to its
   left; as an overlay the rail moves the same way or hides under it (pick one, write it in
   DECISIONS).
3. **Focus and Escape** (REDESIGN §5.4): opening a tab focuses its heading or first useful
   control; Escape closes the dock unless pinned (after menus and dialogs, before a tool);
   focus returns to the launcher; a hidden tab's controls are out of the tab order.
4. **Sheets tab** (UI-12): "Add sheet" and "Fit to drawing" on top (Fit disabled on an empty
   board with the reason); the list with a drag handle and up/down buttons; paper as chips
   (`A3 · L`) that open a paper chooser with a small paper picture and live millimetre sizes;
   size and orientation as radio groups; the title strip as a radio group showing its source
   ("Project default · Minimal") with Override and "Reset to project default"; the author line
   previewed as it will print, with a note on where the name is kept (TTL-3); "Insert PDF…" as a
   way to start a sheet from a page.
5. **Library tab** (UI-13): when My library is empty, the starter grid leads; "Add selection" is
   enabled only with shapes selected (and says so when not); captions on two lines, full name in
   the tooltip ("PRELIMINARY stamp" no longer cut).
6. **"Sheets (n)" replaces "+ Sheet" and "Sheets"** everywhere: the PDF menu, the main menu's
   Insert group and the first-use cue open this tab.
7. **Dialogs owned here** re-laid-out with the kit: paper, author, PDF insert (page grid with
   selection count, region, mode as a radio group, placement summary; the on-device message
   kept).
8. **iPad**: the dock is an overlay full height at the right; upright, it covers the canvas and
   the row shows under it as the library does today (D-041).
9. **Zone test** extended to every tab, docked and overlay, with a 70-character title.

## Out of scope

The Revisions tab's content, output readiness, the issue flow and backup (Phase 20). Anything that
changes a PDF. Stored data. The library's own logic.

## Done when

- [ ] E2E: cycle Sheets → Library → Revisions → Find → Escape; only one tab body is visible and
      reachable by keyboard at each step; repeat pinned and unpinned (audit B's acceptance check,
      `ui-11-dock.spec.ts`).
- [ ] E2E: pinned at 1440 px the canvas narrows and nothing overlaps; the rail sits left of the
      dock at all seven viewports (`ui-zones.spec.ts`).
- [ ] E2E: a tab's scroll and selection survive switching away and back.
- [ ] E2E: Fit to drawing is disabled on an empty board with its reason, and works on a drawn one.
- [ ] E2E: paper size, orientation and strip are radio groups (by role); the strip shows its
      project default and Reset puts it back.
- [ ] E2E: "Add selection" is disabled with nothing selected; the starter grid shows first when
      My library is empty.
- [ ] E2E: no label in the dock or its dialogs is cut off (`scrollWidth > clientWidth`) at the
      seven viewports.
- [ ] Every existing sheets, strip, insert and library spec passes (helpers updated, listed in
      the PR); the five tablet flows pass touch-only.
- [ ] Golden PDF suite unchanged.
- [ ] Screenshots of each tab and dialog, light and dark, desktop and iPad.

## Gate

With Phase 17, ends at **U2** (MILESTONES.md). Whichever of the two merges second opens the
issue. It does not pause anything.

## Pitfalls

- Excalidraw closes its sidebar on taps outside it; portaled dialogs need the
  `data-prevent-outside-click` wrapper (Phase 11 notes).
- Excalidraw decides when the sidebar can dock by window width; tests set the viewport, never the
  class.
- Library update races (Phase 11 notes) still apply when the tab is remounted.
