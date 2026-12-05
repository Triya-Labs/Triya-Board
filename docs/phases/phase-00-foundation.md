# Phase 0 — Foundation

**Goal.** A deployed, installable, offline-capable app that shows a locked-down Excalidraw canvas,
with the toolchain, CI, tests and deploy pipeline every later phase relies on.

**Requirements.** CAN-1, CAN-3 (on screen), PRV-1, PRV-2, PERF-1 (harness only).

**Depends on.** Repository settings in [REPO-SETUP.md](../REPO-SETUP.md). The Cloudflare secrets
may be missing; the deploy job must then skip, not fail.

**Read first.** ARCHITECTURE §2, §3, §4, §11, §12, §13. TESTING.md.

## In scope

1. **Scaffold.** Vite + React + TypeScript (strict). Latest stable versions, pinned exactly.
   `@excalidraw/excalidraw` pinned to `0.18.1`. Record every version in DECISIONS.md.
2. **Scripts** (this is a contract; later phases and CI call these names):
   - `npm run dev`, `npm run build`, `npm run preview`
   - `npm run lint`, `npm run typecheck`, `npm run test` (Vitest), `npm run e2e` (Playwright)
   - `npm run check` = lint + typecheck + test + build
3. **Folder layout and dependency rules** from ARCHITECTURE §3, enforced by lint.
4. **Excalidraw adapter** (`src/excalidraw`): lazy `<BoardCanvas>`, `CanvasApi` wrapper, and the
   full privacy lockdown table in ARCHITECTURE §4.3. Fonts copied from the package into the build
   and `EXCALIDRAW_ASSET_PATH` set before the library loads.
5. **App shell.** One route that shows the canvas full-screen. Light and dark theme toggle. Phone
   notice for small viewports. The drawing is kept in memory only; persistence is Phase 1.
6. **PWA.** Manifest (name "Triya Board", icons, `display: standalone`), service worker that
   precaches all build output including fonts and lazy chunks, and a "Reload to update" prompt.
   Placeholder icons are fine; keep them simple and original.
7. **CSP.** `public/_headers` for Cloudflare Pages and the matching `<meta>` tag.
8. **Tests.**
   - Vitest set up with one real unit test.
   - Playwright set up with two projects: `chromium` and `webkit-ipad` (iPad viewport, touch).
   - The **egress fixture**: any request to another origin fails the test. On for all specs.
   - Specs: app loads and a rectangle can be drawn; app loads offline after one online visit; no
     collaboration, AI, share-link, library-browser or embed control is present in the UI.
9. **Performance harness.** `bench/` page mounting bare Excalidraw; a Playwright check comparing
   time-to-interactive canvas with the app's editor (fails above +10 %); a size budget for the
   initial chunk.
10. **CI** (`.github/workflows/ci.yml`): job `verify` runs `npm run check`; job `e2e` runs
    `npm run e2e`. These two job names become the required status checks.
11. **Deploy** (`.github/workflows/deploy.yml`): `cloudflare/wrangler-action`,
    `pages deploy dist --project-name=triya-board`. Production on push to `main`, preview on PR
    branches. Skips cleanly when `CLOUDFLARE_API_TOKEN` is not set.
12. **Repo files.** `LICENSE` is already present. Add `.gitignore`, `.editorconfig`, `.nvmrc`. Expand
    `README.md` with how to run, build and self-host.

## Out of scope

Any persistence, projects, sheets, or Triya Board features on the canvas.

## Done when

- [x] `npm run check` and `npm run e2e` pass locally and in CI, on both Playwright projects.
- [x] The egress test proves a full draw session makes zero off-origin requests, and the test is
      shown to fail when a deliberate off-origin request is added (then removed).
- [x] With the network disabled after first load, the app reloads and the canvas works.
- [x] Excalidraw fonts load from the app origin (asserted in a test).
- [x] The lockdown spec passes: none of the removed features is reachable from the UI.
- [x] The performance check and the size budget run in CI and pass.
- [x] A lint rule fails when a file outside `src/excalidraw` imports the Excalidraw runtime
      (demonstrated in the PR description).
- [ ] A PR preview deploy and, after merge, a production deploy succeed, or the deploy job reports
      "skipped: secrets not configured".
- [x] DECISIONS.md lists the pinned versions.

The preview half of the deploy item is met: the job on pull request #2 reported "skipped: secrets
not configured". The production half is confirmed after the merge. Both results are recorded in
[STATUS.md](../STATUS.md).

## Pitfalls

- Pushing files under `.github/workflows/` needs the workflow permission. If the push is refused,
  stop and tell Shubham (see REPO-SETUP.md).
- Excalidraw needs its CSS imported (`@excalidraw/excalidraw/index.css`) and a sized container.
- `'unsafe-inline'` for styles is expected with Excalidraw. Scripts must not need it.
- If Cloudflare injects scripts (Web Analytics, Rocket Loader), the CSP will block them and the
  console will show it. That is a settings problem for Shubham, not a reason to relax the CSP.
