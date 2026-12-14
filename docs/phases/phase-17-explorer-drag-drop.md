# Phase 17 — Explorer drag and drop

**Goal.** Move boards and folders by dragging them, with mouse, finger or pencil, the way a file
explorer does, and drop a `.excalidraw` file onto a folder to import it there.

**Requirements.** TREE-9, TREE-10; keeps ORG-2, ORG-3, EXP-5. See
[REDESIGN.md](../REDESIGN.md) §6.2.

**Depends on.** Phase 16. Runs in parallel with Phases 15 and 19.

**Read first.** REDESIGN.md §6. ARCHITECTURE §10.2 (drops, D-023). Phase 16's code and
DECISIONS entries. `tests/e2e/touch.ts`, `tests/e2e/annotations.ts` (`touchDrag`).

**Owns.** `src/features/explorer/drag*` and its tests. Uses Phase 16's move plans and storage
calls unchanged.

## In scope

1. **Pointer-based drag** (not the HTML drag API): mouse starts after 6 px; touch and pencil after
   a 400 ms long-press without moving; one item or the whole selection.
2. **While dragging**: ghost ("SP-001 Site plan" or "3 items"); the target place highlighted as
   a block with its contents (a board stands for its folder; no line between rows, since the
   order is automatic: D-070); folders open after 600 ms of hovering; auto-scroll near
   the list's edges; "not allowed" over invalid targets (Phase 16's validity rules); Esc, a second
   finger or a drop outside cancels.
3. **Drop** runs the same one-transaction move as "Move to…", with the toast and Undo.
4. **External files** (TREE-10): a `.excalidraw` file dropped on a folder or project row becomes a
   new board there (EXP-5 rules otherwise: no sheets, number or revisions). Dropped anywhere else
   it still goes to Unfiled. Zips keep going through the import preview.
5. **Accessibility**: drag has a keyboard and touch equivalent (cut and paste, Move to…), and the
   live region announces where an item was moved.

## Out of scope

Dragging boards out of the Explorer onto the canvas. Reordering (Q3). Drag in the editor's
Explorer is inherited for free once Phase 21 mounts the same component.

## Done when

- [ ] E2E (chromium, mouse): drag a board into a folder of another project; the clash warning
      shows; Undo returns it (`tree-9-drag.spec.ts`).
- [ ] E2E (webkit-ipad, touch only): long-press and drag a folder into another folder; it moves
      with its contents; a drag onto its own child is refused and changes nothing.
- [ ] E2E: hover-to-open and auto-scroll in a tree taller than the window.
- [ ] E2E: drop a `.excalidraw` fixture on a folder → new board in that folder; drop on the
      canvas or the empty Home → Unfiled, as before.
- [ ] Unit: drag state machine (thresholds, long-press, cancel paths).
- [ ] A slow touch drag sends `touchmove` (Phase 12 notes) and Excalidraw never sees the gesture.
- [ ] Screenshots: drag in progress over a folder, "not allowed" state, on desktop and iPad.

## Pitfalls

- Made-up touch gestures slower than 500 ms need `touchmove` events or WebKit raises the context
  menu (Phase 12 notes).
- `pointercancel` arrives on iPad when the page scrolls: the list must not scroll natively while a
  drag is armed (`touch-action: none` on the dragged row only after the long-press).
- The window-level drop listener of D-023 takes `.excalidraw` drops first; the Explorer's folder
  target must be checked there, not in a nested handler.

## Gate

With Phase 15, ends at **U2** (MILESTONES.md). Whichever of the two merges second opens the
issue. It does not pause anything.
