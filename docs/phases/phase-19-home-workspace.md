# Phase 19 — Home workspace

**Goal.** Home becomes a workspace: a single-row header, the Explorer in a left pane, and a main
pane showing the selected project or folder as cards with thumbnails or as a drawing register.
Trash and About are restyled to match.

**Requirements.** UI-12; keeps HOME-1, HOME-2, HOME-4, SRCH-1, STO-3, STO-5, PRV-2, PRV-3.
See [REDESIGN.md](../REDESIGN.md) §3, §4.

**Depends on.** Phases 16 and 18 (or 16 alone if Q6 is no). Runs in parallel with Phases 15 and
17.

**Read first.** REDESIGN.md. ARCHITECTURE §10.4, §11. DECISIONS D-025, D-041.
`src/features/home/`, `src/features/trash/`, `src/features/about/`, `src/features/search/`,
`src/features/backup/BackupStatus.tsx` (home variant).

**Owns.** `src/features/home/`, `src/features/trash/`, `src/features/about/`,
`src/features/search/`. Mounts `src/features/explorer/` without changing it (a prop or an event
at most, agreed with Phase 17 through the PR description).

## In scope

1. **Header**, one row at 1024 px and up: brand mark and name; search with Ctrl+K hint; backup
   pill (dot and one word, details in its dialog and tooltip; storage % inside it); theme switch
   (Light, Dark, System); "Open file…"; primary "Quick sketch" with Alt+N. Overflow menu for
   About, Install, Feedback, Trash below 1200 px.
2. **Left pane** (240–320 px, resizable, remembered): *Recent*, *All boards*, then the Explorer;
   Trash with its count at the bottom. Selecting a project or folder fills the main pane.
3. **Main pane**: breadcrumb of the selection; view switch *Cards | Register*; sort; quick filters
   *All*, *Issued*, *Draft changes*, *Never issued*.
   - **Cards**: thumbnail (16:9, Phase 18), number badge, title, revision or draft chip, place,
     "Changed 2 h ago". Card menu = the Explorer's row menu (one action list).
   - **Register**: table with number, title, latest rev, rev date, draft state, changed; sortable
     columns; rows open the board; works by touch (no hover-only actions).
4. **Search** (SRCH-1) replaces the main pane with results as cards or rows, the place of each
   shown; Ctrl+K focuses it.
5. **Empty and first-run states**: an empty project says what to do with buttons; Home with no
   boards (rare, HOME-3 lands on a canvas) shows Quick sketch.
6. **Upright iPad**: the left pane becomes a drawer opened from the header; the main pane is full
   width.
7. **Trash** and **About** use the kit: Trash as a list with kind icons, origin, days left, Restore
   per row, "Empty Trash" in the header with its confirmation.

## Out of scope

Explorer behaviour (Phases 16–17). Thumbnail making (Phase 18).

## Done when

- [ ] E2E: the header is one row at 1024, 1280 and 1440 px, with the backup reminder state too
      (`ui-12-home.spec.ts`).
- [ ] E2E: selecting a folder in the left pane lists its boards in the main pane; Register view
      sorts by number and by rev date.
- [ ] E2E: quick filters show only issued / draft-changed boards.
- [ ] E2E: Ctrl+K focuses search; results open boards; Esc clears.
- [ ] E2E: theme switch on Home changes Home and the editor, and survives reload with no flash.
- [ ] E2E: upright iPad: drawer opens and closes by touch; touch audit passes.
- [ ] HOME-1, HOME-2, HOME-4, SRCH-1, TRASH, STO-3/5 and PRV-2/3 specs pass (helpers updated,
      listed in the PR); first launch still lands on the canvas (HOME-3).
- [ ] Home chunk stays out of the shell; size named in the PR.
- [ ] Screenshots: Home cards and register, light and dark, desktop and iPad both ways; Trash;
      About.

## Pitfalls

- The Phase 9 cosmetic: "Mirror paused — click to resume" wrapped the header; the pill must have
  a fixed shape whatever its state.
- Date formatting is created lazily (D-025) for start-up speed; keep it that way.
- Thumbnails come from `blob:` URLs: revoke them when cards unmount.
