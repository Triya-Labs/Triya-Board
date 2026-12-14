# Phase 14 — Editor layout

**Goal.** Give each part of the editor one job and stop the collisions: identity and output at
the top, Excalidraw's drawing tools untouched in the middle, view controls at the bottom right,
the annotation rail restyled, the main menu with icons and groups, and a first-use cue on a
blank board.

**Requirements.** UI-4 (top, bottom and rail), UI-5, UI-6, UI-7, UI-8, UI-9 (editor toasts),
UI-10. See [REDESIGN.md](../REDESIGN.md) §4.2, §5.3.

**Depends on.** Phase 13 (and gate U1 if Q2 is yes). Runs in parallel with Phases 16 and 18.

**Read first.** REDESIGN.md §2–§5. ARCHITECTURE §4.2, §6.5, §11, §12. DECISIONS D-039, D-040,
D-041. `src/features/board/`, `src/features/annotations/`, `src/excalidraw/ExcalidrawCanvas.tsx`,
`src/features/backup/BackupStatus.tsx`.

**Owns.** `src/features/board/`, `src/features/annotations/`, the menu and top-right parts of
`src/excalidraw/ExcalidrawCanvas.tsx`. Mounts `BackupStatus` inside the status popover without
changing it (Phase 20 owns its content).

## In scope

1. **Document island** (UI-5), top-left after Excalidraw's menu button: Home (labelled); a
   breadcrumb *Project ›* (omitted for Unfiled); number and title. The number is never shortened;
   the title shortens before the island would reach Excalidraw's toolbar, and the full name shows
   on focus and in the tooltip. Tapping the name opens "Title and number…"; double-click (or the
   menu's Rename) edits the title in place, Enter keeps, Esc cancels.
2. **Status** in the island, one word with a dot: *Saving…*, *Saved*, *Could not save* (with
   Retry), *Draft · since Rev A* (attention colour; Phase 20 makes it open the Revisions tab),
   *Read-only* (with "Take over editing here"). Its popover says "Saved in this browser" and
   holds the existing backup status for now. The draft banner and its collision with Excalidraw's
   hint go away.
3. **Top-right**: a "PDF" menu button (Download draft PDF, Issue revision…, wired to today's
   actions; Phase 20 adds the readiness rules) beside Excalidraw's sidebar trigger.
4. **Bottom-right view group** (UI-6): style as a segmented *Clean | Hand-drawn* (its state named,
   "Style · Clean", on focus), Grid and Snap switches (moved from the rail), then Excalidraw's
   help. The bottom bar of today is gone; Sheets and Revisions buttons stay in the PDF menu and
   Excalidraw's sidebar until Phase 15 puts them in the dock.
5. **Annotation rail** (UI-7): Excalidraw's island surface, radius and shadow; the four tools
   only; the selected tool as a pale lavender tile with an indigo icon, like Excalidraw's; while
   one is active Excalidraw shows no other active tool (use `setActiveTool({ type: "custom" })`
   if it fits D-039's driving, otherwise clear the highlight from outside); tooltips with name,
   shortcut (Shift+D, Shift+L, Shift+C, Shift+B) and first step; an instruction line above the
   bottom row while a tool is active ("Pick the first point. Type the value; this sketch is not
   to scale. Esc to cancel"); "Renumber balloons" shown beside the rail while the balloon tool is
   active or a balloon is selected, with how many labels it changes. Positioned with
   `right: calc(var(--tb-dock-w) + 12px)`.
6. **Main menu** (UI-8): an icon on every item (`MainMenu.Item icon`); groups *Board*, *Insert*
   (Add sheet, Insert PDF…), *Output*, *View*, *Help*, with the same row height and shortcut
   column as Excalidraw's items; the menu button labelled "Main menu" for assistive tech; "Reset
   the canvas" removed if Q7 is yes (the lockdown test asserts it is gone).
7. **First-use cue** (UI-10): on a board with no elements, a dismissible line under the toolbar:
   "Start drawing anywhere. Add a sheet when you want a PDF." with Add sheet and Insert PDF
   buttons. It goes on the first element or when dismissed (remembered per device). HOME-3 is
   unchanged.
8. **Upright iPad**: the row of its own (D-041) carries the status and the view group; the
   island shows Home, number and status.
9. **Zone test** extended to the island, PDF button, view group, rail, cue and instruction line,
   with a 70-character title, the library sidebar open and closed.

## Out of scope

The dock and its tabs (Phase 15). Output readiness, the Revisions tab and backup content
(Phase 20). The Explorer in the editor (Phase 21).

## Done when

- [ ] E2E: the island shows breadcrumb, number and title; the title shortens and the number
      never does with a 70-character title at 1024 px; inline rename works by mouse and touch,
      Esc cancels (`ui-5-document-island.spec.ts`).
- [ ] E2E: status goes Saving… → Saved; a forced save failure shows Could not save with Retry;
      a second window shows Read-only and can take over from it.
- [ ] E2E: with an annotation tool active no Excalidraw tool shows as active; the instruction
      line shows; Esc cancels the tool and restores Excalidraw's.
- [ ] E2E: every Triya Board menu item has an icon and sits in its group; "Reset the canvas" is
      absent (if Q7 yes); the menu button's accessible name is "Main menu".
- [ ] E2E: the first-use cue shows on a new blank board, its buttons work, and it is gone after
      the first element and stays gone after dismissal.
- [ ] E2E: `ui-zones.spec.ts` passes for the top, bottom and rail zones at the seven viewports.
- [ ] Every existing editor spec passes (helpers updated, listed in the PR); the touch audit and
      the five tablet flows pass on `webkit-ipad`.
- [ ] PERF-1 start-up and drawing checks pass; shell size named in the PR.
- [ ] Screenshots: editor light and dark, desktop and iPad both ways, menu open, a tool active,
      the cue, the status popover.

## Pitfalls

- Excalidraw has no top-left render prop: the island is positioned by `EditorScreen` over the
  canvas container and must leave Excalidraw's menu button clickable.
- At 1024 px Excalidraw's toolbar starts about 130 px from the left. Measure, do not guess.
- The island is on the editor's first paint: watch the shell size; the popover and the cue load
  after the canvas.
- Excalidraw's `MainMenu.Item` renders `icon` at its own size; draw icons on the same grid.
