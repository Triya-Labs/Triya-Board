# Phase 10 — Annotation tools

**Goal.** Four engineering annotation tools plus grid and snap, all made of ordinary Excalidraw
shapes that behave smartly inside Triya Board.

**Requirements.** ANN-1, ANN-2, ANN-3.

**Depends on.** Phase 9 and gate M3.

**Read first.** ARCHITECTURE §4.1, §6.1, §6.4, §6.5.

## In scope

1. **Tool strip:** a Triya Board strip of four tools beside Excalidraw's toolbar, usable by touch
   and pencil, with keyboard shortcuts that do not collide with Excalidraw's. A tool is entered
   with `setActiveTool({ type: "custom", customType })` and driven by pointer subscriptions. After
   one use the tool returns to selection unless the tool lock is on, matching Excalidraw's habit.
2. **Dimension line** (typed value, not measured): press, drag, release. Creates a native arrow
   with arrowheads at both ends and a bound text label. The label opens for typing at once. The
   value is whatever the user types; nothing is measured (PRD principle 5). Tagged
   `kind: "dimension"`.
3. **Leader:** press at the target, drag to where the note goes, release, type. A native arrow with
   one arrowhead at the target, grouped with a text element at the tail. Tagged `kind: "leader"`.
4. **Revision cloud:** drag a rectangle; a closed line element with scalloped edges is created.
   On resize the reconciler regenerates the scallops so their size stays constant instead of
   stretching. Tagged `kind: "revcloud"`.
5. **Numbered balloon:** tap to place a circle with a number as bound text. Numbers run 1, 2, 3 …
   per board in creation order. Deleting a balloon leaves a gap by default; a "Renumber balloons"
   action closes gaps. A balloon's number can be overridden by editing its text, and the reconciler
   then leaves that balloon alone (`role: "manual"`). Tagged `kind: "balloon"`.
6. **Styling:** annotations take the board's current stroke colour and the clean font; they follow
   the clean style by default regardless of the hand-drawn toggle, and can be restyled afterwards
   like any shape.
7. **Grid and snap** (ANN-2): two toggles in the Triya Board UI wired to `gridModeEnabled` and
   `objectsSnapModeEnabled`, remembered per device.
8. **Graceful degradation** (ANN-3): in plain Excalidraw each annotation is an ordinary, editable
   arrow, line, ellipse or text. Nothing is lost; the smart behaviour simply does not run.
9. **Copies:** duplicating or pasting an annotation keeps its metadata (use `onDuplicate` where
   needed). A pasted balloon takes the next number.
10. **PDF:** add corpus scenes with each annotation, in both styles, to the golden suite. Dimension
    and leader text must come out as real text.

## Out of scope

Measured dimensions, true scale, CAD features, discipline symbol libraries (PRD non-goals).

## Done when

- [ ] Unit: revision cloud point generation for a range of sizes — closed path, constant scallop
      size within a tolerance, stable for the same bounds.
- [ ] Unit: balloon numbering — sequence, deletion gap, renumber, manual override, paste.
- [ ] Unit: reconcile remains idempotent with all four kinds present.
- [ ] E2E: draw a dimension line and type "1200"; the label is bound to the arrow and moves with
      it.
- [ ] E2E: draw a leader and type a note; moving the group keeps them together.
- [ ] E2E: draw a revision cloud, resize it to double width; the scallop count roughly doubles and
      their size is unchanged.
- [ ] E2E: place three balloons → 1, 2, 3; delete 2; place another → 4; Renumber → 1, 2, 3.
- [ ] E2E: grid and snap toggles work and persist across reload.
- [ ] E2E: undo after creating each annotation removes it in one step.
- [ ] A saved board with all four annotations loads in the bare Excalidraw bench page as ordinary
      shapes, with no errors.
- [ ] Golden suite includes and passes the annotation scenes; dimension and leader text is
      extractable.
- [ ] All E2E flows pass on `webkit-ipad` by touch.

## Pitfalls

- Custom tools get no rubber-band preview from Excalidraw. Draw the preview on the overlay canvas
  from Phase 3 while the pointer is down, then create the real elements on release.
- Do not swallow pointer events Excalidraw needs for panning and pinch-zoom on tablets.
- If a tool cannot be driven from outside the library at acceptable quality, the acceptable
  fallback is "insert a ready-made annotation at the view centre, then adjust it". Record the
  decision. Do not patch the library.
