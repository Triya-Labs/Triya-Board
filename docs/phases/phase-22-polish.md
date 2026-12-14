# Phase 22 — Consistency pass and 1.1 readiness

**Goal.** Walk the whole product as one, fix what the parallel phases left uneven, and hand
Shubham a build he can release as 1.1.

**Requirements.** UI-21, UI-22, and a check of every UI and TREE ID in REQUIREMENTS.md; the PRD's
whole section 4 still holds.

**Depends on.** Phases 13 to 21 merged.

**Read first.** REDESIGN.md. REQUIREMENTS.md. STATUS.md known issues from Phases 13–21.

**Owns.** Anything, for fixes only. No new features.

## In scope

1. **Audit** every UI-n and TREE-n: its test exists, passes and tests what the row says. The PR
   has the table.
2. **Consistency sweep** with the screenshot set of every screen and state, light and dark,
   desktop and iPad: spacing, alignment, icon sizes, wording (REDESIGN §9), empty states, focus
   rings. The same board must carry the same name, number and revision label in every view
   (island, Explorer, cards, list, Revisions tab, file names). Fix in place.
3. **Accessibility** (UI-21): contrast 4.5:1 for text and 3:1 for control outlines in both
   themes (automated, every screen); the app at 200 % browser zoom; a keyboard walk through Home,
   Move, Sheets and Library with visible focus, the Escape order and focus return (REDESIGN
   §5.4); roles; reduced motion.
4. **Keyboard shortcuts panel** (UI-22): every Triya Board shortcut (Alt+N, Ctrl+K, Ctrl+P, F2,
   tree keys, and the annotation tools Shift+D, Shift+L, Shift+C, Shift+B with a one-line example
   each), from the main menu's Help group and About; readable by touch.
5. **Backup round trip** (automated): back up everything, restore into a clean browser profile,
   compare the number of projects, folders and boards, every revision label and every stored PDF
   byte for byte; and a disconnected mirror folder shows Reconnect.
6. **Performance**: PERF-1 checks, shell size, Home and Explorer timings with the 5 000-board
   data.
7. **Docs**: ARCHITECTURE (a "UI system" section), TESTING (the zone and token tests), README
   screenshots, STATUS.
8. **Version** `1.1.0` in `package.json` (Shubham tags it when he wants it in production; sessions
   never tag or release).

## Done when

- [ ] Audit table in the PR, every row proven.
- [ ] Contrast check passes on every screen in both themes; the editor and Home work at 200 %.
- [ ] The keyboard walk passes.
- [ ] The backup round trip passes.
- [ ] `ui-zones.spec.ts` passes with every panel combination at the seven viewports.
- [ ] Five tablet flows pass touch-only; the touch audit passes.
- [ ] PERF-1 start-up and drawing checks pass; shell size named.
- [ ] Full screenshot set in `/mnt/project-files/redesign-screenshots/phase-22/`, shared.

## Gate

Ends at **U3** (MILESTONES.md), which includes a short test with colleagues: find a board, mark
up a PDF, produce a draft PDF, unaided and without issuing by accident. Open the issue; do not
wait for it; never start a release.
