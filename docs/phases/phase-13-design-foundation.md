# Phase 13 — Design foundation

**Goal.** One visual language for every Triya Board surface, bound to Excalidraw's own, and the
parts every later redesign phase builds with: tokens, icons, a component kit, the canvas zone
layout with its collision test, toasts and one dialog layout. Every existing dialog and screen
picks up the new look through the shared styles, without being re-laid-out yet.

**Requirements.** UI-1, UI-2, UI-3, UI-4 (the test and the zone variables), UI-9 (the toast
system), UI-11 (the dialog layout), UI-14, UI-15 (tokens for both themes). See
[REDESIGN.md](../REDESIGN.md) §4, §7.

**Depends on.** The plan PR. Answers to Q1, Q2 and Q7 (defaults in REDESIGN.md §9 if none).

**Read first.** REDESIGN.md (all). ARCHITECTURE §4.3, §11, §12. `src/ui/tokens.css`,
`src/ui/dialog.css`, `src/ui/Dialog.tsx`, `src/ui/notices.css`, `src/ui/icons.tsx`,
`src/excalidraw/lockdown.css`. DECISIONS D-016, D-019, D-041.

**Owns.** `src/ui/` (tokens, icons, new `src/ui/kit/`), `src/app/` start-up, `scripts/` (new
lint), `tests/e2e/ui-*.spec.ts`. May touch every `.css` file to replace literal values with
tokens, and nothing else in them.

## In scope

1. **Tokens** (REDESIGN §4.1): rewrite `src/ui/tokens.css` in base, semantic and layout layers.
   Inside `.excalidraw` the semantic tokens read Excalidraw's variables (verified in 0.18.1:
   `--island-bg-color`, `--shadow-island`, `--color-primary`, `--color-primary-light`,
   `--color-surface-low`, `--color-surface-mid`, `--color-surface-high`, `--ui-font`,
   `--default-button-size`, `--border-radius-lg`); outside, fallbacks equal Excalidraw's light and
   dark values. Control height per Q1 (default: 36 px for `pointer: fine`, 44 px for
   `pointer: coarse`).
2. **Font.** Assistant from the fonts the build already copies out of Excalidraw
   (`public/excalidraw-assets/fonts/Assistant`), declared with `@font-face` and
   `font-display: swap`, precached. Home, Trash and About use it too.
3. **Replace literal look values** in every `.css` under `src/` with tokens. Add
   `scripts/lint-css-tokens.ts` to `npm run lint`: a hex colour, `rgb(`/`hsl(`, a font family or a
   px `border-radius` outside `tokens.css` fails (lockdown and Excalidraw-specific selectors may
   use Excalidraw variables).
4. **Icons** (REDESIGN §4.2): every icon in the list, drawn for this repo, 20 px grid, 1.5 px
   stroke. A unit test renders each and checks its view box and stroke.
5. **Component kit** `src/ui/kit/`: Button (primary, secondary, quiet, danger), IconButton,
   Island, Menu (anchored popover with icons, groups, shortcut hints, keyboard and touch; becomes
   a sheet only where the viewport cannot fit it), Toast, Tabs, Segmented, Chip, Tooltip (on
   hover, focus and long-press; never the only place a label lives), Dialog, InlineEdit,
   EmptyState, Skeleton. Each with unit tests for its logic and a touch check.
6. **Dialog layout**: header with title and a × button, scrolling body, footer with secondary
   actions left and the primary right. `src/ui/Dialog.tsx` adopts it, so every existing dialog
   gets it. Footers that wrapped (backup dialog) fit on one row at 1024 px.
7. **Toasts** replace `Notices` placement: bottom-centre above the bottom row, stacked, with an
   optional action button ("Undo", "Export PDF"), polite live region, 6 s (errors stay until
   closed). The `showNotice` API keeps working; an `action` field is added.
8. **Zone layout**: layout tokens (`--tb-inspector-w`, `--tb-bar-h`, `--tb-safe-top`,
   `--tb-safe-bottom`) and `tests/e2e/ui-zones.spec.ts`, the collision test of REDESIGN §4.3, at
   the six viewports. It starts with the surfaces this phase fixes (toasts, dialogs); Phases 14,
   15 and 20 add each remaining surface in the PR that fixes its collision. No case is ever added
   as skipped or expected to fail.
9. **Start-up**: no blank white "Loading" screen (a skeleton in the theme's colours); the theme is
   applied before first paint (a copy of the theme setting the entry script can read
   synchronously), closing the Phase 1 known issue.
10. **Gallery** for gate U1: a route that exists only in development and e2e builds
    (`/dev/gallery`), showing every kit component, the icon set, and sample dialogs, in light and
    dark. Not in the production build (checked by the size script or a build test).
11. **Q1 consequence**: if Shubham picks adaptive sizing, update CLAUDE.md's touch line,
    ARCHITECTURE §11 and the touch audit helper so the 44 px check runs where the input is touch
    (`webkit-ipad`), and add a 36 px check for `chromium`. Record in DECISIONS.

## Out of scope

Moving or re-laying-out any screen (Phases 14–19). The Explorer. Thumbnails.

## Done when

- [ ] Lint: no look value outside `tokens.css` (`scripts/lint-css-tokens.ts` with its unit test).
- [ ] E2E: Triya Board controls in the editor have Excalidraw's computed radius, font family,
      island background and shadow, light and dark (`ui-tokens.spec.ts`).
- [ ] E2E: control heights match Q1 on `chromium` and `webkit-ipad`.
- [ ] E2E: a toast never overlaps Excalidraw's toolbar or bottom row at the six viewports
      (`ui-zones.spec.ts`).
- [ ] E2E: every existing dialog has a header ×, closes with it and with Esc, and its footer fits
      one row at 1024 × 768 and on an upright iPad.
- [ ] E2E: a stored dark theme is on the first painted frame (no light frame).
- [ ] E2E: no blank screen at cold start: the first frame shows the skeleton or the canvas.
- [ ] The gallery route exists in e2e builds and not in the production build.
- [ ] Every existing spec passes; selector changes are listed in the PR.
- [ ] Shell within budget; size named in the PR.
- [ ] Screenshots (gallery, home, editor, a dialog; light and dark; desktop and iPad) shared.

## Gate

Ends at **U1**: open the gate issue with the U1 checklist (MILESTONES.md). If Shubham answered
yes to Q2, write "U1 waiting — wave 1 paused" in STATUS.md; the coordinator starts wave 1 only
after Shubham says the look is right.

## Pitfalls

- Excalidraw sets its variables on `.excalidraw` and `.excalidraw.theme--dark`; anything portaled
  outside that element (our dialogs) does not see them. Use the fallbacks or portal into the
  container.
- `pointer: coarse` is what an iPad reports with a pencil too; a desktop with a touch screen
  reports `fine` for its primary pointer. Use `any-pointer: coarse` only after testing both.
- Assistant has no italic and a limited weight range; check 400/600/700 exist before using them.
- The 4 kB gz CSS budget of the shell is small: start-up skeleton styles must be tiny.
