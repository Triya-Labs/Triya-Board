# Phase 21 — Consistency pass and 1.1 readiness

**Goal.** Walk the whole product as one, fix what the parallel phases left uneven, and hand
Shubham a build he can release as 1.1.

**Requirements.** UI-15, UI-16, and a check of every UI and TREE ID in REQUIREMENTS.md; the PRD's
whole section 4 still holds.

**Depends on.** Phases 13 to 20 merged.

**Read first.** REDESIGN.md. REQUIREMENTS.md. STATUS.md known issues from Phases 13–20.

**Owns.** Anything, for fixes only. No new features.

## In scope

1. **Audit** every UI-n and TREE-n: its test exists, passes and tests what the row says. The PR
   has the table.
2. **Consistency sweep** with the screenshot set of every screen and state, light and dark,
   desktop and iPad: spacing, alignment, icon sizes, wording (REDESIGN §8), empty states, focus
   rings. Fix in place.
3. **Accessibility** (UI-15): AA contrast in both themes (automated check of text against its
   background on every screen), focus order, ARIA roles, reduced motion.
4. **Keyboard shortcuts panel** (UI-16): every Triya Board shortcut (Alt+N, Ctrl+K, Ctrl+P, F2,
   tree keys, annotation keys), from the menu and About; works by touch to read.
5. **Performance**: PERF-1 checks, shell size, Home and Explorer timings with the 5 000-board
   data.
6. **Docs**: ARCHITECTURE (a "UI system" section), TESTING (the zone and token tests), README
   screenshots, STATUS.
7. **Version** `1.1.0` in `package.json` (Shubham tags it when he wants it in production; sessions
   never tag or release).

## Done when

- [ ] Audit table in the PR, every row proven.
- [ ] Contrast check passes on every screen in both themes.
- [ ] `ui-zones.spec.ts` passes with every panel combination at the six viewports.
- [ ] Five tablet flows pass touch-only; the touch audit passes.
- [ ] PERF-1 start-up and drawing checks pass; shell size named.
- [ ] Full screenshot set in `/mnt/project-files/redesign-screenshots/phase-21/`, shared.

## Gate

Ends at **U3** (MILESTONES.md). Open the issue; do not wait for it; never start a release.
