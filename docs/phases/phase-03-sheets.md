# Phase 3 — Sheets

**Goal.** Users place paper-sized sheets on the infinite canvas. What is inside a sheet is issued
content; what is outside is scratch. This phase also builds the smart-layer framework that the
title strip, stamp and annotation tools reuse.

**Requirements.** SHT-1, SHT-2, SHT-3, SHT-4, SHT-5, SHT-6 (canvas side), ANN-3 (framework).

**Depends on.** Phase 2 and gate M1.

**Read first.** ARCHITECTURE §4.1, §6.1, §6.2, §6.4, §12.

## In scope

1. **Smart-layer framework** (`src/smart`): the `customData.triya` types, the `reconcile()` pure
   function with a registry of per-kind rules, and the runner that applies results after
   pointer-up and on metadata changes with `CaptureUpdateAction.NEVER`.
2. **Sheet geometry** in `core/sheets.ts`: paper sizes A4, A3, A2, Letter, Tabloid in both
   orientations, the scene-unit mapping (1 unit = 1/96 inch at scale 1), sheet scale *k* derived
   from frame width, "what prints" and "what crosses" as pure functions over element bounds.
3. **Place a sheet** (SHT-1, SHT-2): a "Sheet" control opening a size and orientation chooser that
   works by touch. The sheet appears centred in the view. The first sheet on a device defaults to
   A3 landscape; after that the last choice is remembered.
4. **Sheet element:** a native frame with `kind: "sheet"`, named "Sheet N — A3 landscape" and kept
   in sync by the reconciler. Resizing snaps back to the paper's aspect ratio. Changing size or
   orientation of an existing sheet is possible from the sheet list.
5. **Sheet list panel** (SHT-4): shows sheets in order, drag or up/down buttons to reorder, tap to
   jump to a sheet, delete (through normal undo, since elements are scene content). Order is
   written to `customData.triya.order`.
6. **Fit a sheet around my content** (SHT-5): uses the selection if there is one, otherwise
   everything not already on a sheet. Algorithm in ARCHITECTURE §6.2. Warns when the smallest text
   would print under 7 pt and lets the user continue.
7. **Crossing elements** (SHT-6, canvas side): frame clipping off; an overlay canvas above
   Excalidraw dims the part of each crossing element that lies outside its sheet. The overlay
   follows scroll and zoom and never takes pointer events.
8. **Export of sheet facts for later phases:** `listSheets(scene)` returning id, order, paper size,
   scale, rectangle, printing element ids and crossing element ids.

## Out of scope

Title strip, PDF output, the issue preview flags (Phase 5 uses the crossing list built here).

## Done when

- [ ] Unit: paper sizes in scene units are correct for all ten size/orientation pairs.
- [ ] Unit: `reconcile` is idempotent on a property-test corpus; it never alters elements without
      `customData.triya`.
- [ ] Unit: printing and crossing classification for inside, outside, straddling and rotated
      elements.
- [ ] Unit: fit picks A4 for small content, switches orientation for tall content, picks the
      smallest *k* for oversized content, and raises the small-text warning at the threshold.
- [ ] E2E: place a sheet with defaults (A3 landscape first time); place another with a different
      size; the third placement offers the last choice.
- [ ] E2E: reorder sheets in the list; the names and "Sheet X of Y" source data update; order
      survives reload.
- [ ] E2E: resize a sheet by a corner; it keeps the paper's aspect ratio.
- [ ] E2E: an element dragged across a sheet edge is reported as crossing and the overlay draws a
      dim region (assert on overlay pixels or on the overlay's draw list).
- [ ] E2E: undo after placing a sheet removes it; the reconciler does not add undo steps of its own.
- [ ] A board with sheets, saved as `.excalidraw` and loaded in the bare Excalidraw bench page,
      shows named frames and all content, with no errors.
- [ ] Performance check still passes with three sheets and 500 elements on the board.
- [ ] All E2E flows pass on `webkit-ipad` by touch.

## Pitfalls

- Excalidraw moves frame children with the frame through `frameId`. That is welcome behaviour, but
  printing must stay geometric (ARCHITECTURE §6.2). Test a shape that overlaps a sheet without
  being its child.
- The reconciler must not run during a drag or while text is being edited.
- If native frames cannot be made to behave (for example the library forces clipping, or frame
  resize cannot be corrected without flicker), use the fallback in the risk register: a locked
  rectangle with metadata. Record the decision; keep `listSheets` unchanged for callers.
