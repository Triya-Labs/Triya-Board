# Phase 4 — Title strip

**Goal.** Every sheet carries an auto-filled, locked title strip, built from ordinary shapes.

**Requirements.** TTL-1, TTL-2, TTL-3.

**Depends on.** Phase 3.

**Read first.** ARCHITECTURE §6.1, §6.3, §6.4.

## In scope

1. **Strip generator** in `src/smart/titleStrip.ts`: a pure function from (sheet, field values,
   variant) to a list of elements — rectangles, lines and text — all `locked`, all tagged
   `kind: "titleStrip"` with a `part` name, grouped, positioned along the bottom edge inside the
   sheet and scaled by the sheet scale *k* so the printed size is constant.
2. **Fields** (TTL-2): project, title, document number, revision, date, "Sheet X of Y", author,
   "NTS". Number is omitted when blank. Project is omitted for boards in Unfiled. Author is omitted
   when not set. The layout closes up when a field is omitted; it does not leave empty boxes.
3. **Variants** (TTL-1): none, minimal, minimal plus revision table. The revision table appears on
   Sheet 1 only and lists label, date and description of each revision. With no revisions yet it
   shows headings and one empty row. Phase 5 supplies real rows through the reconcile context.
4. **Variant choice:** per board, with a per-project default, changed from the sheet list panel.
   New projects default to "minimal".
5. **Revision and date fields before Phase 5:** revision shows "–" and date shows today's date in
   `YYYY-MM-DD`. Phase 5 replaces these with the issued values.
6. **Author name** (TTL-3): asked once, the first time a strip that would show it is created. The
   prompt can be skipped. Stored in `settings` on the device only. Editable later in settings.
7. **Reconcile rules:** the strip is regenerated when the sheet moves or resizes, when the sheet
   order changes, and when title, number, project, author or variant change. Editing a strip
   element by unlocking it in the app is reverted on the next reconcile. Deleting a sheet deletes
   its strip.
8. **Long values:** title and project wrap to a second line, then truncate with an ellipsis. The
   strip never grows outside the sheet.

## Out of scope

The compact stamp for PDF-background sheets (Phase 7). PDF output. A title block editor, logos,
approval or signature boxes (PRD non-goals).

## Done when

- [ ] Unit: generator output for each variant; omitted fields close up; Unfiled omits project.
- [ ] Unit: the strip's printed height is the same for *k* = 1 and *k* = 2.
- [ ] Unit: reconcile with a strip present is idempotent; changing one field changes only that
      field's text element.
- [ ] E2E: place a sheet → the strip appears filled in; rename the board → the strip updates;
      reorder sheets → "Sheet X of Y" updates on every sheet.
- [ ] E2E: the author prompt appears once, can be skipped, and the answer is used on later boards.
- [ ] E2E: strip elements cannot be selected or moved on the canvas.
- [ ] E2E: switching variant to "none" removes the strip; "minimal plus revision table" shows the
      table on Sheet 1 only.
- [ ] A saved board opened in the bare Excalidraw bench page shows the strip as ordinary locked
      shapes and text.
- [ ] All E2E flows pass on `webkit-ipad` by touch.

## Pitfalls

- Text elements need correct `width`/`height` for their font; measure through the adapter rather
  than guessing, or the PDF text position will be off in Phase 6.
- Use the clean font for the strip regardless of the board's current drawing style.
- Keep strip element ids stable across reconciles (derive them from sheet id + part) so that
  autosave and `draftHash` do not churn.
