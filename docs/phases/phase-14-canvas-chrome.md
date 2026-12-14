# Phase 14 — Canvas chrome

**Goal.** Inside a board, Triya Board's controls look and behave like Excalidraw's own and sit in
fixed zones that never collide: a board island top-left, a slim action bar at the bottom, the
annotation rail restyled, the canvas menu with icons and groups.

**Requirements.** UI-4 (top and bottom zones), UI-5, UI-6, UI-7, UI-8, UI-9 (editor toasts).
See [REDESIGN.md](../REDESIGN.md) §4.3.

**Depends on.** Phase 13 (and gate U1 if Q2 is yes). Runs in parallel with Phases 16 and 18.

**Read first.** REDESIGN.md §2–§4. ARCHITECTURE §4.2, §6.5, §11, §12. DECISIONS D-039, D-040,
D-041. `src/features/board/`, `src/features/annotations/`, `src/excalidraw/ExcalidrawCanvas.tsx`,
`src/features/backup/BackupStatus.tsx`.

**Owns.** `src/features/board/`, `src/features/annotations/`, the menu part of
`src/excalidraw/ExcalidrawCanvas.tsx`, `src/features/backup/BackupStatus.tsx` (editor variant),
`src/features/library/library.css` (captions only).

## In scope

1. **Board island** (UI-5), top-left after Excalidraw's menu button: Home button; breadcrumb
   *Project › Folder › Title* (project omitted for Unfiled; parts shorten from the left before the
   island would reach Excalidraw's toolbar); the title edits inline on tap or double-click (Enter
   keeps, Esc cancels; number editing stays in "Title and number…"); the status chip: *Saved*,
   *Saving…*, *Not saved* (error), *Draft · since Rev A* (amber; tap opens Revisions), *Issued ·
   Rev A*, *Read-only* (with "Take over editing here" next to it). The draft banner and its
   collision with Excalidraw's hint go away.
2. **Bottom action bar** (UI-6): style as a segmented *Clean | Hand-drawn*, *+ Sheet*, *Issue…*;
   the backup status as a compact chip with a dot (full text in its dialog and tooltip). Sheets
   and Revisions buttons remain until Phase 15 moves them into the inspector.
3. **Annotation rail** (UI-7): Excalidraw's island surface, radius and shadow; lavender active
   state; groups (tools | grid, snap | renumber) with dividers; while an annotation tool is active
   Excalidraw shows no other active tool (use `setActiveTool({ type: "custom", customType })` if
   it fits D-039's driving, otherwise clear its highlight from outside); tooltips with names.
   Positioned with `right: calc(var(--tb-inspector-w) + 16px)`, so it follows the library sidebar
   already.
4. **Canvas menu** (UI-8): an icon on every item (`MainMenu.Item icon`), groups with headings
   *Board*, *Sheets and revisions*, *View*, *App*; shortcut hints where they exist; "Reset the
   canvas" removed if Q7 is yes (lockdown test updated to assert it is gone).
5. **Library captions**: two lines with `line-height: 1.25`, full name in the tooltip
   ("PRELIMINARY stamp" no longer cut).
6. **Upright iPad**: the row of its own (D-041) restyled with the same parts; the island shows the
   title and the chip only.
7. **Collision test** extended to the new zones, with the library sidebar open and closed.

## Out of scope

The inspector and moving Sheets and Revisions into it (Phase 15). The Explorer in the editor and
quick open (Phase 20). Dialog contents.

## Done when

- [ ] E2E: the island shows breadcrumb, title and chip; inline rename works by mouse and by touch,
      Esc cancels, the title is saved (`ui-5-board-island.spec.ts`).
- [ ] E2E: the chip goes Saved → Draft · since Rev A after an edit of an issued board, and tapping
      it opens Revisions.
- [ ] E2E: a second window shows Read-only and can take over from the chip.
- [ ] E2E: with an annotation tool active, no Excalidraw tool shows as active; switching back
      restores Excalidraw's.
- [ ] E2E: every Triya Board menu item has an icon; "Reset the canvas" is absent (if Q7 yes).
- [ ] E2E: `ui-zones.spec.ts` passes for the top and bottom zones and the rail at the six
      viewports, library open and closed.
- [ ] Every existing editor spec passes (helpers updated, listed in the PR); the touch audit
      passes on `webkit-ipad`.
- [ ] PERF-1 start-up and drawing checks pass; shell size named in the PR.
- [ ] Screenshots: editor light and dark, desktop and iPad (both orientations), menu open, rail
      with a tool active, draft chip.

## Pitfalls

- Excalidraw has no top-left render prop: the island is positioned by `EditorScreen` over the
  canvas container, and must leave Excalidraw's menu button clickable.
- At 1024 px Excalidraw's toolbar starts about 130 px from the left. Measure, do not guess.
- The bar's code is on the editor's first paint path: watch the shell size.
- Excalidraw's `MainMenu.Item` renders `icon` at its own size; draw icons on the same 20 px grid.
