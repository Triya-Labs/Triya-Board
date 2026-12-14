# Phase 21 — Explorer in the editor, quick open

**Goal.** Work across boards without going Home, as in an IDE: the Explorer opens beside the
canvas, the breadcrumb reveals the board in it, and Ctrl+P jumps to any board.

**Requirements.** TREE-14 (if Q5 is yes; if no, only the breadcrumb reveal on Home is built).
See [REDESIGN.md](../REDESIGN.md) §4.2, §6.

**Depends on.** Phases 15 and 16 (and 17 for drag inside it, which comes for free). Runs in
parallel with Phase 20.

**Read first.** REDESIGN.md §5.3, §6. ARCHITECTURE §5.4 (board locks), §12. DECISIONS from
Phases 14–17. `src/features/board/EditorScreen.tsx`, `src/features/explorer/`.

**Owns.** `src/features/board/` (Explorer mount, quick open), new `src/features/quickopen/`.

## In scope

1. **Explorer panel**: opened from an Explorer button in the document island and from the menu;
   slides in from the left over the canvas (floating; it does not resize the canvas), 280–360 px,
   remembered open or closed per device. The current board is highlighted and scrolled to.
   Opening another board saves this one first (as leaving through Home does) and keeps the panel
   open.
2. **New board next to this one**: the panel's "New board" defaults to the current board's folder.
3. **Breadcrumb reveal**: tapping the project part of the document island's breadcrumb opens the panel at that
   folder.
4. **Quick open** (Ctrl+P, and a search button in the panel for touch): a list filtered as you
   type over number and title (and on-canvas text, marked), recent first; Enter opens. Own
   component: Excalidraw 0.18.1 does not export its command palette.
5. **Lazy**: the panel and quick open load on first use, never on the editor's first paint.
6. **Zones**: the panel is a zone of its own in `ui-zones.spec.ts`; Excalidraw's menu button and
   the document island stay reachable while it is open.

## Out of scope

Tabs of open boards. Split view. Opening two boards in one window.

## Done when

- [ ] E2E: open the panel, open another board from it; the first board's last stroke is saved;
      the panel stays open with the new board highlighted (`tree-14-explorer-editor.spec.ts`).
- [ ] E2E: a board open in another window opens read-only from the panel (STO-6 unchanged).
- [ ] E2E: Ctrl+P → type a number → Enter opens that board; on iPad the panel's search does the
      same by touch.
- [ ] E2E: breadcrumb part → panel opens on that folder.
- [ ] E2E: `ui-zones.spec.ts` with the panel open at the seven viewports.
- [ ] PERF-1 start-up check unchanged (panel not on first paint); shell size named in the PR.
- [ ] Screenshots: panel open with the current board highlighted; quick open; on iPad.

## Pitfalls

- Switching boards inside one editor must release the old board's lock after the save and before
  taking the new one (ARCHITECTURE §5.4); reuse the Home path rather than inventing a second.
- Keyboard focus: Ctrl+P must not fire while typing in a canvas text element.
