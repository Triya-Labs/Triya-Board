# Triya Board — instructions for Claude

Triya Board is an offline-first PWA whiteboard for engineers, built on Excalidraw. Users sketch,
place the result on a sheet, freeze it as a revision, and issue it as a clean PDF. No accounts, no
server, and nothing ever leaves the device.

## Read before you work

1. **PRD** — `Triya Board — Product Requirements Document (v0.2) (export).md` in the repo root.
   The source of truth for what to build. Never edit or rename it.
2. **`docs/STATUS.md`** — where development stands and what is next.
3. **`docs/AUTODRIVE.md`** — how to run a phase from start to merged PR, and when to stop and ask.
4. **The current phase file** in `docs/phases/`.
5. **`docs/ARCHITECTURE.md`** — how the PRD is built. Read the sections the phase file names.

For phases 13–22 (UI redesign and Explorer) also read `docs/REDESIGN.md` first: its rules on
parallel threads, file ownership and reserved decision numbers apply.

Also: `docs/PLAN.md` (all phases), `docs/REQUIREMENTS.md` (ID → phase → test),
`docs/DECISIONS.md` (why things are the way they are), `docs/TESTING.md`,
`docs/DATA-FORMAT.md`, `docs/MILESTONES.md`, `docs/REPO-SETUP.md`, `docs/DEPLOY.md`.

When documents disagree: PRD, then ARCHITECTURE, then the phase file. Fix the lower one in your PR.

## Commands

```
npm ci                 install
npm run dev            dev server
npm run check          lint + typecheck + unit tests + build + size budget   (run before every commit)
npm run lint           Biome and the layer rules (scripts/lint-layers.ts)
npm run format         Biome, writing fixes
npm run typecheck      tsc for the app and for scripts, tests and config
npm run test           unit tests (Vitest)
npm run e2e            builds the app and the bench page, then Playwright:
                       chromium, webkit-ipad, then the PERF-1 start-up check
npm run golden         PDF fidelity suite: every corpus scene's PDF against the canvas
                       (tests/golden; limits are frozen, see docs/TESTING.md)
```

Playwright needs its browsers once: `npx playwright install chromium webkit`. To run one spec
against an existing build: `npx playwright test tests/e2e/<file> --project=chromium --trace off`.
See `docs/TESTING.md`.

## Rules that are never broken

**Privacy (PRV-1).** No user content goes over the network. No analytics, telemetry, error
reporting, remote fonts, CDNs or third-party requests of any kind. Every asset is bundled and
precached. The egress test must stay on and green. A new runtime dependency that makes network
requests is not allowed.

**Excalidraw stays unmodified.** `@excalidraw/excalidraw` is pinned to an exact version and used as
a library. No fork, no patch, no monkey-patching, no deep imports into its internals. Only
`src/excalidraw/` imports its runtime. If something truly cannot be built from outside, stop and
ask; the PRD makes a fork Shubham's decision.

**Custom features are ordinary shapes.** Sheets, title strips, stamps and annotations are native
Excalidraw elements with `customData.triya`. A board must open sensibly in plain Excalidraw.

**Nothing is destroyed outside the Trash.** Deleting anything a user made moves it to the Trash
for 30 days. This includes code paths in migrations and imports.

**Stored data is sacred.** Real boards live on the production site from Phase 1. A change to the
stored format follows ARCHITECTURE §5.5: copy, verify, then switch. Multi-record writes are single
transactions. Issued revisions and their PDFs are never modified or regenerated.

**Tests are not negotiable.** Never skip, delete or loosen a test, raise a fidelity threshold, or
shrink the golden corpus to get a green build. Fix the code or stop and ask.

**PDF output.** Match the canvas first, keep text as real text always, stay vector where that
matches. PDFs are always light on white.

**Not CAD.** Nothing is measured or to scale. Dimension values are typed by the user.

## Working conventions

- One phase, one PR, one session. Stay in the phase's scope. Do not start the next phase.
- TypeScript strict. No `any` without a comment saying why.
- Layering (lint-enforced): `src/core` is pure; UI reaches storage only through repositories in
  `src/storage`; features do not import each other's internals. See ARCHITECTURE §3.
- Heavy code is lazy-loaded: PDF engine, pdf.js, zip, mirror. The editor's initial load
  is the app shell and Excalidraw, nothing else (PERF-1).
- Nothing runs on the pointer-move path. Reconcile and autosave run after pointer-up or on a
  debounce.
- Triya Board's own screens work by touch and pencil with no keyboard: 44 px targets by touch
  (36 px with a mouse, 40 px fields, DECISIONS D-050), nothing hover-only. Canvas input is left
  to Excalidraw.
- Look values (colours, fonts, radii, shadows) live in `src/ui/tokens.css` only; build screens
  from the kit in `src/ui/kit/` (`npm run gallery` shows it). `npm run lint` enforces the first.
- English only. No phone layouts.
- Every feature ships with unit tests for its logic and an end-to-end test for its flow, passing on
  both `chromium` and `webkit-ipad`.
- Limits and thresholds live in `src/core/limits.ts`, not scattered through the code.
- Test fixtures (drawings, PDFs, library items, icons) are made for this repo. Do not commit
  third-party documents or copy published libraries.
- Commit messages: imperative, with the requirement IDs touched, for example
  `Add sheet placement dialog (SHT-1, SHT-2)`.

## Pull requests

- Use `.github/pull_request_template.md`. List each "Done when" item with the test that proves it.
- Update `docs/STATUS.md` and `docs/REQUIREMENTS.md` in the same PR, and `docs/DECISIONS.md` plus
  `docs/ARCHITECTURE.md` when a design choice was made or changed.
- Enable auto-merge (squash). Shubham decided on 2026-12-05 that phase PRs merge on green checks.
  Never merge by hand or bypass checks.
- If the phase ends at a milestone gate (after phases 2, 6, 9, 12), open the gate issue. Since
  2026-12-05 the gates do not pause development (DECISIONS D-002): the next phase starts anyway.
- A missing or skipped Cloudflare deploy does not hold up a phase.
- `main` deploys to staging; production changes only when Shubham runs the Release workflow from
  a `v*` tag (`docs/DEPLOY.md`). Never create a `v*` tag or start a release yourself.

## When to stop and ask Shubham

A requirement cannot be met as written; a done criterion fails after its fallback; a fork or patch
of Excalidraw looks necessary; a format change cannot be made safely; something needs a secret,
setting or account. Explain what you found, give options and a recommendation, and wait.
