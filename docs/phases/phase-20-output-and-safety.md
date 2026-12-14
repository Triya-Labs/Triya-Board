# Phase 20 — Output and safety

**Goal.** Make output predictable and data safety easy to understand. One readiness check decides
what the PDF actions offer; a draft download and an issued record are named and shown apart; the
Revisions tab reads as a history; save, backup and mirror are explained in one calm place.

**Requirements.** UI-15, UI-16, UI-17; keeps REV-1 to REV-10, OUT-2 to OUT-4, SHT-3, SHT-5,
SHT-6, STO-2, STO-3, STO-5, EXP-2, EXP-3. See [REDESIGN.md](../REDESIGN.md) §4.3.

**Depends on.** Phase 15. Runs in parallel with Phase 21.

**Read first.** REDESIGN.md §4.3, §9. ARCHITECTURE §7.3, §7.4, §8.4, §10.2–§10.4. DECISIONS
D-029, D-032, D-035, D-036, D-037. `src/features/revisions/`, `src/features/backup/`.

**Owns.** `src/features/revisions/` (Revisions tab content, issue dialog, preview, casual
export), `src/features/backup/` (status, popover content, dialog). The PDF menu and the status
popover were placed by Phase 14; this phase fills them.

## In scope

1. **One readiness check** (UI-15), a pure function in `src/core`, used by the PDF menu, the
   Revisions tab, the first-use cue and the main menu:
   - *Empty board*: both actions disabled with "Draw something or insert a PDF to get started"
     and an Insert PDF button.
   - *Drawn, no sheet*: "Download draft PDF" offers the casual export (OUT-4); "Issue revision…"
     offers "Fit to drawing" or "Place sheet" first (REV-2, SHT-5), then continues.
   - *Ready*: both enabled.
   - *Storage critical* (STO-5): issue paused with the reason and "Empty Trash"; draft download
     still works.
2. **Names**: "Download draft PDF" (always marked DRAFT, REV-9) and "Issue revision…". Before a
   download or an issue, the preview shows the sheet count, what outside the sheets is left out
   (a "Show outside content" switch on the preview), crossing elements (SHT-6) and the file name
   (OUT-3).
3. **Issue review**: one dialog in steps: details (number, suggested label, date, change note) →
   preview → confirm, with the label, page count and file name on the confirm button's line.
   After issue, the toast "Rev A issued" with "Download issued PDF". Nothing about the PDF or the
   frozen scene changes (golden suite and REV tests unchanged).
4. **Revisions tab** (UI-16): "Working draft" on top (*Draft · since Rev A* or *No changes since
   Rev A*) with "Issue revision…"; then one row per revision: label, date, sheet count, note,
   "Download issued PDF", "Open" (read-only), and a menu with Withdraw (latest only, with its
   explanation) and the two restore choices (REV-8). The status's Draft word opens this tab.
5. **Save, backup and mirror** (UI-17): the status popover says "Saved in this browser" and,
   separately, the backup state ("No separate backup yet. Save a copy before switching devices
   or clearing site data." or "Backed up 2 h ago"), the folder mirror state, and storage use,
   with "Download backup ZIP" and "Backup and mirror…" (the dialog). A save failure shows "Could not save" with
   what to do.
6. **Backup dialog**: header with ×; summary on top; one primary "Download backup ZIP"; a *Folder
   mirror* section (link, pause state, Reconnect when permission was revoked, unlink); one
   "Import backup" menu with *ZIP file…* and *Folder…*; footer on one row. A revoked or missing
   mirror folder offers Reconnect or Download backup ZIP.
7. **Import**: the existing preview (D-035) says in plain words that everything is added as a
   copy and nothing is merged or replaced, with counts of projects, boards and revisions, before
   anything is written.
8. **Board and Home wording**: "Move to Trash" with the 30-day period in confirmations and Undo
   toasts that this phase owns (revisions, drafts).

## Out of scope

The PDF engine and stored PDFs. The backup format. The mirror job. Home's layout (Phase 19).

## Done when

- [ ] Unit: the readiness check for empty, drawn-without-sheet, ready and storage-critical boards.
- [ ] E2E: on an empty board both PDF actions are disabled with the reason; Insert PDF works from
      there (`ui-15-output.spec.ts`).
- [ ] E2E: drawn board without a sheet: "Issue revision…" leads through Fit to drawing to the
      preview without losing the issue; "Download draft PDF" gives a DRAFT casual export.
- [ ] E2E: the preview's "Show outside content" switch and the file name are shown before
      confirming.
- [ ] E2E: the Revisions tab lists label, date, sheet count and Download issued PDF, which saves
      the stored PDF byte for byte.
- [ ] E2E: the status popover shows saved, backup, mirror and storage states; "Download backup
      ZIP" from it counts as a backup (STO-3).
- [ ] E2E: a revoked mirror permission shows Reconnect; Reconnect resumes the mirror.
- [ ] Every REV, OUT, STO and EXP spec passes (helpers updated, listed in the PR); the golden
      suite is unchanged; the five tablet flows pass touch-only.
- [ ] Screenshots: empty, drawn and ready PDF menus; issue steps; Revisions tab; status popover;
      backup dialog; light and dark; desktop and iPad.

## Pitfalls

- REV-2 requires the preview to be the generated PDF itself; any "print preview" is that PDF,
  never a canvas view.
- Stored PDFs and frozen scenes are write-once: a new label or file name never rewrites them.
- The status popover is lazy: the island on first paint shows only the word and the dot.
