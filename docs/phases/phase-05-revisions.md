# Phase 5 — Revisions

**Goal.** The primary job of the product: freeze a board as a revision, store its PDF, and manage
the revision history. PDFs in this phase are assembled correctly but each sheet's content is a
raster image; Phase 6 makes it vector.

**Requirements.** REV-1 … REV-10, OUT-2, OUT-3, SHT-6 (PDF clip and preview flags), CAN-3 (PDF
side), TRASH-1 (replaced drafts and withdrawn revisions).

**Depends on.** Phase 4.

**Read first.** ARCHITECTURE §5.2, §5.3, §7 (all), §8.1, §8.3.

## In scope

1. **PDF document assembly** (`src/pdf`), lazy-loaded:
   - one page per sheet, in sheet order, at the sheet's exact paper size, on white (OUT-2)
   - content clipped at the sheet rectangle (SHT-6)
   - light theme always, whatever the screen theme is (CAN-3)
   - file name built from number, revision and title, with unsafe characters removed; the same
     data in the PDF properties (OUT-3). Blank number is simply left out.
   - a DRAFT mark on every page when asked for (REV-9)
   - sheet content through the **raster emitter** only: `exportToCanvas` of the printing elements
     at 300 DPI on paper. `pdfEngine` is recorded as `raster-1`.
   - The emitter interface is the one in ARCHITECTURE §8.1 so that Phase 6 adds emitters without
     changing callers.
2. **Issue revision** (REV-1, REV-2, REV-3, REV-4): the flow in ARCHITECTURE §7.3.
   - With no sheet, offer "Fit a sheet around my content" first.
   - Suggested label from the board's own sequence and the project's scheme, editable; duplicates on
     the same board are blocked with a clear message.
   - Date defaults to today; description is free text.
   - The preview renders the **generated PDF** with pdf.js, page by page, and lists every crossing
     element with a highlight on the page and a "Show on canvas" action. The user can cancel to
     fix, or continue.
   - Confirm stores everything in one transaction.
   - Route heavy writes through a `storageGate()` function that currently always allows. Phase 8
     gives it real limits.
3. **Title strip integration:** revision and date fields show the issued values; the revision table
   variant lists real revisions. The strip is reconciled before the snapshot is frozen.
4. **Draft state** (REV-9): the editor shows "Draft – changes since Rev X" when
   `draftHash !== issuedHash`, and nothing when equal. Exporting the current draft as a PDF adds
   the DRAFT mark in the first case. A board never issued is simply a draft.
5. **Revision list** per board: label, date, description, with actions:
   - Open read-only (REV-7) at `/b/<boardId>/r/<revisionId>`, canvas in view mode.
   - Export stored PDF (REV-7): the exact stored bytes, never regenerated.
   - Edit description only (REV-5).
   - Withdraw (REV-6): latest revision only, with confirmation. The revision moves to the Trash for
     30 days; its label becomes available again; `issuedHash` falls back to the previous revision.
   - Restore into this board (REV-8): the current draft goes to the Trash as a `draft` item; the
     revision's scene becomes the draft; the label sequence continues.
   - Open as new board (REV-8): a new board in the same folder with the revision's scene as its
     draft and an empty history.
6. **Moved boards** (REV-10): after a move to a project with another scheme, existing labels stay
   and the next suggestion continues the board's own sequence. Covered by `core/revisions.ts`.
7. **Trash:** `revision` and `draft` items render with useful names, restore correctly, and expire.
   Restoring a withdrawn revision is allowed only if its label is still free and it would again be
   the latest; otherwise the Trash explains why not.
8. **Export current PDF** action for boards with sheets, using the same assembly.

## Out of scope

Vector and real-text output (Phase 6). Casual export of boards without sheets (Phase 6). Storage
limits (Phase 8).

## Done when

- [ ] Unit: assembly produces one page per sheet in order with exact page sizes in points, for
      standard sizes and for *k* ≠ 1.
- [ ] Unit: file-name builder — with and without number, with characters illegal on Windows, with a
      very long title.
- [ ] Unit: PDF properties contain title, number and revision.
- [ ] Unit: next-label logic for all schemes, after a withdraw, and for a moved board (REV-10).
- [ ] Unit: issue is atomic — a failure while storing leaves no revision row, no blobs and an
      unchanged draft.
- [ ] E2E: issue Rev A → the stored PDF opens in pdf.js with the right page count; the strip shows
      "A" and the date; the board shows no draft banner; draw something → banner
      "Draft – changes since Rev A"; export → the PDF contains the DRAFT mark.
- [ ] E2E: issuing with no sheet offers Fit; cancelling the preview stores nothing.
- [ ] E2E: a crossing element is listed in the preview; the PDF page shows it clipped.
- [ ] E2E: duplicate label is blocked; description can be edited afterwards; label and date cannot.
- [ ] E2E: only the latest revision offers Withdraw; after withdrawing, the label is suggested
      again and the revision is in the Trash.
- [ ] E2E: old revision opens read-only and cannot be edited; exporting it yields bytes identical
      to the stored PDF.
- [ ] E2E: "Restore into this board" puts the old draft in the Trash and the next label continues;
      "Open as new board" creates a board with no revisions.
- [ ] E2E: dark mode on screen → issued PDF pages are white with dark ink.
- [ ] E2E: an image used in the draft and in two revisions is one `blobs` row.
- [ ] All E2E flows pass on `webkit-ipad` by touch.

## Pitfalls

- "Freeze the whole board, including scratch space" (REV-1): `sceneBlob` holds every element, not
  just sheet content.
- The preview must show the real PDF, not a canvas re-render. Render the generated bytes.
- Label comparison is case-insensitive and ignores surrounding spaces.
- Do not store the date as a timestamp that shifts with time zone; store `YYYY-MM-DD`.
