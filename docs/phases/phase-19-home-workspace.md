# Phase 19 — Home workspace

**Goal.** Home becomes a visual index for returning work: a single-row header, navigation and the
Explorer on the left, and one collection of boards on the right, seen as Recent, a project or
folder, or search results, as cards with pictures or as a drawing register. Trash and About are
restyled to match.

**Requirements.** UI-18; keeps HOME-1, HOME-2, HOME-3, HOME-4, SRCH-1, STO-3, STO-5, PRV-2,
PRV-3. See [REDESIGN.md](../REDESIGN.md) §4.4.

**Depends on.** Phases 16 and 18 (or 16 alone if Q6 is no). Runs in parallel with Phases 15 and
17.

**Read first.** REDESIGN.md. ARCHITECTURE §10.4, §11. DECISIONS D-025, D-041.
`src/features/home/`, `src/features/trash/`, `src/features/about/`, `src/features/search/`.

**Owns.** `src/features/home/`, `src/features/trash/`, `src/features/about/`,
`src/features/search/`. Mounts `src/features/explorer/` and the backup status without changing
them (a prop or an event at most, named in the PR).

## In scope

1. **Header**, one row from 1024 px: brand mark and name; search ("Search boards, numbers or
   drawing text", Ctrl+K hint); "Open file…"; primary "Quick sketch" with Alt+N. Theme switch
   (Light, Dark, System) and About, Install and Feedback in an overflow menu. Backup and Trash
   leave the header.
2. **Left pane** (240–320 px, resizable, remembered): *Recent*, *All boards*, then the Explorer
   (projects, folders, "+ New project"); at the bottom *Trash* with its count and *Backup and
   storage* with the status dot and percentage, which opens the backup dialog.
3. **Main pane: one collection, three views** (Recent, a selected project or folder, search
   results). Breadcrumb of the selection; view switch *Grid | List*; sort (Last opened first by
   default, Number, Title, Last changed); quick filters *All*, *Issued*, *Draft changes*,
   *Never issued*. The chosen view, sort and scroll position are kept when coming back from a
   board.
   - **Grid**: cards with the thumbnail (16:9, Phase 18; a paper outline and "No drawing yet" for
     a blank board), number, title, revision or draft chip, short date ("Today", "11 Dec"; the
     full time in the tooltip and accessible description), "…" menu = the Explorer's row menu.
   - **List** (the drawing register): number, title, project, latest issue and its date, draft
     state, last opened; sortable columns; rows open the board; works by touch.
4. **Sparse states**: one board shows one card and "Continue drawing"; an empty project explains
   what to do with "New board" and "New folder" buttons; no placeholder cards.
5. **Search** (SRCH-1) shows its result count and Clear, highlights the matched text, and labels
   matches found in drawing text ("in drawing: …flange…") apart from title and number matches.
   Esc clears.
6. **Upright iPad**: the left pane is a drawer opened from the header; the main pane is full
   width.
7. **Trash and About** use the kit: Trash as a list with kind icons, where it came from, days
   left, Restore per row, "Empty Trash" with a confirmation that names what goes; About keeps its
   statements (an issue is neither a lock nor a signature, PRD principle 6).

## Out of scope

Explorer behaviour (Phases 16–17). Making thumbnails (Phase 18). The backup dialog's content
(Phase 20).

## Done when

- [ ] E2E: the header is one row at 1024, 1280 and 1440 px, in every backup state
      (`ui-18-home.spec.ts`).
- [ ] E2E: selecting a folder lists its boards; List view sorts by number and by issue date;
      the view and scroll survive opening a board and coming back.
- [ ] E2E: quick filters show only issued, draft-changed or never-issued boards.
- [ ] E2E: search shows the count, highlights the match, labels a drawing-text match, Clear and
      Esc reset it; Ctrl+K focuses it.
- [ ] E2E: a blank board's card shows "No drawing yet"; a single board shows "Continue drawing".
- [ ] E2E: the theme switch on Home changes Home and the editor and survives reload with no flash.
- [ ] E2E: upright iPad: the drawer opens and closes by touch; the touch audit passes.
- [ ] HOME-1 to HOME-4, SRCH-1, TRASH, STO-3/5 and PRV-2/3 specs pass (helpers updated, listed in
      the PR); first launch still lands on the canvas (HOME-3).
- [ ] The Home chunk stays out of the shell; size named in the PR.
- [ ] Screenshots: Home grid and list, light and dark, desktop and iPad both ways; search; Trash;
      About.

## Pitfalls

- The Phase 9 cosmetic: "Mirror paused — click to resume" wrapped the header. The status now
  lives in the left pane and must keep a fixed shape in every state.
- Date formatting is created lazily (D-025) for start-up speed; keep it that way.
- Thumbnails come from `blob:` URLs: revoke them when cards unmount.
