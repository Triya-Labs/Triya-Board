# Phase 15 — Docked inspector and dialogs

**Goal.** Sheets, Revisions and Library live in one right-hand inspector, docked beside the canvas
on wide screens, instead of floating panels that cover the annotation rail. The panels and the
board's dialogs (paper, issue, preview, casual export, PDF insert, backup) are re-laid-out with the
kit so nothing is cut off.

**Requirements.** UI-4 (right zone), UI-10, UI-11 (contents). See
[REDESIGN.md](../REDESIGN.md) §4.3.

**Depends on.** Phase 14. Runs in parallel with Phases 17 and 19.

**Read first.** REDESIGN.md §3, §4.3. ARCHITECTURE §6.2, §7.3, §9, §10.4, §10.5. DECISIONS
D-032, D-033, D-040. `src/features/sheets/`, `src/features/revisions/`, `src/features/library/`,
`src/pdf-insert/`, `src/features/backup/`, the sidebar part of
`src/excalidraw/ExcalidrawCanvas.tsx`.

**Owns.** `src/features/sheets/`, `src/features/revisions/`, `src/features/library/`,
`src/pdf-insert/` (UI only), `src/features/backup/` dialogs, the sidebar part of
`src/excalidraw/ExcalidrawCanvas.tsx`.

## In scope

1. **Inspector** (UI-10): Excalidraw's `DefaultSidebar` with tabs *Sheets*, *Revisions*,
   *Library* (Library is already a tab there, D-040). Docked when the window is wide enough
   (Excalidraw decides; `docked`/`onDock` are public props in 0.18.1), floating otherwise. The
   last tab and the docked choice are remembered in settings. The top-right trigger opens the last
   tab. The Sheets and Revisions buttons leave the bottom bar; the status chip's Draft tap and
   "Issue…" open the Revisions tab.
2. **`--tb-inspector-w`** follows the sidebar's real width when docked and open, so the rail moves
   left; when floating, the rail is hidden under the panel rather than overlapping it, or moves the
   same way (pick one, write it in DECISIONS).
3. **Sheets tab**: list with drag handle and up/down buttons (touch), paper as compact chips
   (`A3 · L`) that open a paper menu, strip as a segmented *None | Minimal | Rev table*, "Fit a
   sheet around my content" as a button at the top, empty state with "+ Sheet".
4. **Revisions tab**: timeline of revisions (label, date, description, PDF and open actions),
   current state on top (*Draft · since Rev A* with "Issue…"), withdraw and restore in each row's
   menu.
5. **Dialogs** re-laid-out with the kit: paper, issue (steps: details → preview → confirm),
   preview (toolbar on one row, page count), casual export, PDF insert (page grid, region, mode as
   segmented), backup (status summary on top, mirror part, imports left, "Back up everything"
   right), author.
6. **After issue**: toast "Rev A issued" with "Export PDF".
7. **iPad**: the inspector floats full-height at the right; upright, it covers the canvas and the
   board row shows under it as the library does today (D-041).
8. **Collision test** extended to every tab open, docked and floating.

## Out of scope

The PDF engine and anything that changes a PDF. Stored data. The library's own logic.

## Done when

- [ ] E2E: Sheets, Revisions and Library open as tabs of one panel; docked at 1440 px the canvas
      narrows and nothing overlaps (`ui-10-inspector.spec.ts`, `ui-zones.spec.ts`).
- [ ] E2E: the rail moves left of the docked inspector and is reachable at all six viewports.
- [ ] E2E: no text in the Sheets tab, the library or any dialog is cut off with "…" at the six
      viewports (check `scrollWidth > clientWidth` on labels).
- [ ] E2E: issuing shows the toast with "Export PDF", which exports the stored PDF.
- [ ] Every existing sheets, revisions, insert, library and backup spec passes (helpers updated,
      listed in the PR); the five tablet flows pass touch-only.
- [ ] Golden PDF suite unchanged (no fidelity limit touched).
- [ ] Screenshots of each tab and each dialog, light and dark, desktop and iPad.

## Pitfalls

- Excalidraw closes its sidebar on taps outside it; portaled dialogs need the
  `data-prevent-outside-click` wrapper (Phase 11 notes).
- The sidebar's docking depends on Excalidraw's own width threshold; tests set the viewport, never
  the class.
- Library update races (Phase 11 notes) still apply when the tab is remounted.
