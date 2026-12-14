# Phase 13 — Design foundation

**Goal.** One visual language for every Triya Board surface, bound to Excalidraw's own, and the
parts every later redesign phase builds with: tokens, icons, a component kit, the zone layout and
its collision test, toasts, one dialog layout with correct focus and Escape. Every existing
dialog and screen picks up the new look through the shared styles, without being re-laid-out yet.

**Requirements.** UI-1, UI-2, UI-3, UI-4 (the test and the layout tokens), UI-9 (the toast
system), UI-14 (dialog layout and roles), UI-20, UI-21 (tokens for both themes). See
[REDESIGN.md](../REDESIGN.md) §4.1, §5, §8.

**Depends on.** The plan PR (approved 2026-12-14 with every default: Q1 adaptive sizing, Q2 U1
pauses, Q7 "Reset the canvas" removed).

**Read first.** REDESIGN.md (all). ARCHITECTURE §4.3, §11, §12. `src/ui/tokens.css`,
`src/ui/dialog.css`, `src/ui/Dialog.tsx`, `src/ui/notices.css`, `src/ui/icons.tsx`,
`src/excalidraw/lockdown.css`. DECISIONS D-016, D-019, D-041.

**Owns.** `src/ui/` (tokens, icons, new `src/ui/kit/`), `src/app/` start-up, `scripts/` (a new
lint), `tests/e2e/ui-*.spec.ts`. May touch every `.css` file to replace literal values with
tokens, and nothing else in them.

## In scope

1. **Tokens** (REDESIGN §5.1): rewrite `src/ui/tokens.css` in base, semantic and layout layers.
   Inside `.excalidraw` the semantic tokens read Excalidraw's variables (verified in 0.18.1:
   `--island-bg-color`, `--shadow-island`, `--color-primary`, `--color-primary-light`,
   `--color-surface-low`, `--color-surface-mid`, `--color-surface-high`, `--ui-font`,
   `--default-button-size`, `--border-radius-lg`); outside, the fallbacks equal Excalidraw's light
   and dark values. `--tb-ok` and `--tb-attention` are our own, AA in both themes. Control height
   per Q1 (default 36 px for `pointer: fine`, 40 px fields, 44 px for `pointer: coarse`).
2. **Font.** Assistant from the fonts the build already copies out of Excalidraw
   (`public/excalidraw-assets/fonts/Assistant`), `@font-face` with `font-display: swap`,
   precached. Home, Trash and About use it too. Type scale 12/16, 14/20, 18/24, 24/32.
3. **Replace literal look values** in every `.css` under `src/` with tokens. Add
   `scripts/lint-css-tokens.ts` to `npm run lint`: a hex colour, `rgb(`/`hsl(`, a font family or a
   px `border-radius` outside `tokens.css` fails (selectors that read Excalidraw's variables are
   allowed).
4. **Icons** (REDESIGN §5.2): every icon in the list, drawn for this repo on Excalidraw's grid
   (compare side by side with its toolbar and menu icons and match them). A unit test renders
   each and checks its view box and stroke.
5. **Component kit** `src/ui/kit/`: Button (primary, secondary, quiet, danger), IconButton,
   Island, Menu (anchored popover with icons, groups and shortcut hints; a sheet only where the
   viewport cannot fit it), Popover, Toast, Tabs, Segmented and RadioGroup, Switch, Chip, Tooltip
   (hover, focus and long-press; never the only place a label lives), Dialog, InlineEdit,
   EmptyState, Skeleton. Unit tests for their logic, a touch check each.
6. **Dialog layout and behaviour** (UI-14, REDESIGN §5.4): header with a real title (the dialog's
   accessible name) and a × button; scrolling body; footer with secondary actions left and the
   primary right. Focus moves in on open (first useful control, or the heading when every control
   is disabled), stays inside, and returns to the opener on close. Escape works wherever focus is
   inside the dialog **and** when focus fell to the page behind it. This fixes audit B's Move
   dialog bug (all controls disabled, Escape ignored). `src/ui/Dialog.tsx` adopts it, so every
   existing dialog gets it. The backup dialog footer fits one row at 1024 px.
7. **Toasts** replace the notice placement: bottom-centre above the bottom row, stacked, with an
   optional action ("Undo", "Export PDF"), polite live region, 6 s (errors stay until closed).
   `showNotice` keeps working; an `action` field is added. This also moves the empty-selection
   message off the drawing toolbar (audit B).
8. **Layout tokens and the zone test**: `--tb-dock-w`, `--tb-bar-h`, `--tb-safe-top`,
   `--tb-safe-bottom`, and `tests/e2e/ui-zones.spec.ts` (REDESIGN §5.3) at the seven viewports.
   It starts with what this phase fixes (toasts, dialogs); Phases 14, 15 and 21 add each further
   surface in the PR that fixes it. No case is added as skipped or expected to fail.
9. **Start-up**: no blank white "Loading" screen (a skeleton in the theme's colours); the theme is
   applied before first paint (a copy of the theme setting the entry script can read at once),
   closing the Phase 1 known issue.
10. **Gallery** for gate U1: a route only in development and e2e builds (`/dev/gallery`) showing
    every kit component, the icons and sample dialogs, light and dark. Not in the production build
    (checked by a build test).
11. **Q1 consequence**: with adaptive sizing, update CLAUDE.md's touch line, ARCHITECTURE §11 and
    the touch audit helper so the 44 px check runs where the input is touch (`webkit-ipad`), with
    a 36 px check on `chromium`. Record in DECISIONS.

## Out of scope

Moving or re-laying-out any screen (Phases 14–21). The Explorer. Thumbnails.

## Done when

- [ ] Lint: no look value outside `tokens.css` (`scripts/lint-css-tokens.ts` with its unit test).
- [ ] E2E: Triya Board controls in the editor have Excalidraw's computed radius, font family,
      island background and shadow, light and dark (`ui-tokens.spec.ts`).
- [ ] E2E: control heights match Q1 on `chromium` and `webkit-ipad`.
- [ ] E2E: a toast never overlaps Excalidraw's toolbar or bottom row at the seven viewports
      (`ui-zones.spec.ts`).
- [ ] E2E: every existing dialog has a named title and a ×; closes with ×, with Escape (also when
      all its controls are disabled), and returns focus to its opener; its footer fits one row at
      1024 × 768 and on an upright iPad. The Move dialog with no destination is the regression
      case.
- [ ] E2E: a stored dark theme is on the first painted frame.
- [ ] E2E: no blank screen at cold start: the first frame shows the skeleton or the canvas.
- [ ] The gallery route exists in e2e builds and not in the production build.
- [ ] Every existing spec passes; selector changes are listed in the PR.
- [ ] Shell within budget; size named in the PR.
- [ ] Screenshots (gallery, home, editor, a dialog; light and dark; desktop and iPad) shared.

## Gate

Ends at **U1**: open the gate issue with the U1 checklist (MILESTONES.md). Shubham chose that U1
pauses (Q2): write "U1 waiting — wave 1 paused" in STATUS.md; the coordinator starts wave 1 only
after Shubham says the look is right.

## Pitfalls

- Excalidraw sets its variables on `.excalidraw` and `.excalidraw.theme--dark`; anything portaled
  outside that element (our dialogs) does not see them. Use the fallbacks or portal into the
  container.
- `pointer: coarse` is what an iPad reports with a pencil too; a desktop with a touch screen
  reports `fine` for its primary pointer.
- Check which Assistant weights Excalidraw ships before using 600 or 700.
- The 4 kB gz CSS budget of the shell is small: the start-up skeleton must be tiny.
