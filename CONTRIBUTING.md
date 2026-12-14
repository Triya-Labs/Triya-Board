# Contributing to Triya Board

Thank you for helping. This file says how to run the app, how to test it, and the rules every
change keeps. What the app must do is in the
[product requirements](<Triya Board — Product Requirements Document (v0.2) (export).md>); how it is
built is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Set up

You need Node.js 22 (see `.nvmrc`) and npm.

```
npm ci                                   install the pinned dependencies
npx playwright install chromium webkit   the browsers for the end-to-end tests, once
npm run dev                              the app at http://localhost:5173
```

## Check a change

| Command | What it runs |
| --- | --- |
| `npm run check` | Lint (Biome and the layer rules), type check, unit tests, production build and the app-shell size budget. Run it before every commit. |
| `npm run e2e` | Builds the app and the bench page, then the Playwright suite in Chromium and in iPad WebKit (810×1080, touch), then the PERF-1 start-up and drawing checks. |
| `npm run golden` | The PDF fidelity suite: every corpus scene's PDF against the canvas. Its limits are frozen. |
| `npx playwright test tests/e2e/<file> --project=chromium --trace off` | One spec against the existing build. Use `--project=webkit-ipad` for the iPad. |

Every pull request runs `verify` (the check) and `e2e` (the suites) on GitHub, and both must pass.
A pull request that changes documentation only skips both, which GitHub counts as passed
([docs/TESTING.md](docs/TESTING.md), "Commands").
[docs/TESTING.md](docs/TESTING.md) describes every suite and the test helpers.

## Rules every change keeps

- **Nothing leaves the device.** No analytics, telemetry, error reporting, remote fonts, CDNs or
  third-party requests. Every asset is bundled. The egress test runs in every end-to-end test and
  must stay on. A dependency that makes network requests is not accepted.
- **Excalidraw is used as it is.** It is pinned to an exact version. No fork, patch or
  monkey-patching, and no imports from its internals. Only `src/excalidraw/` imports it.
- **Custom features are ordinary Excalidraw shapes** with their data in `customData.triya`, so a
  board still opens in plain Excalidraw.
- **Nothing is destroyed outside the Trash,** and stored data is upgraded by copy, verify, then
  switch (ARCHITECTURE §5.5). Issued revisions and their PDFs are never changed.
- **Tests are not loosened.** Never skip, delete or weaken a test or raise a fidelity limit to
  get a green build. Fix the code.
- **Layers.** `src/core` is pure logic; screens reach storage only through `src/storage`;
  features do not import each other's internals. The lint enforces it.
- **Fast start.** The app shell has a size budget (`scripts/check-size.ts`), and heavy code (PDF
  engine, pdf.js, zip, folder mirror) is loaded only when needed. Nothing runs on the pointer-move
  path.
- **Touch first for the app's own screens.** Targets of at least 44 px, nothing that only works on
  hover, and every flow usable with no keyboard on an iPad.
- **Limits live in `src/core/limits.ts`.**
- **Tests come with the feature:** unit tests for the logic, an end-to-end test for the flow, in
  both Chromium and iPad WebKit.
- **Fixtures are made for this repository.** No third-party documents or copied libraries.
- **Dependencies.** A new runtime dependency needs a licence compatible with MIT. Run
  `node scripts/notices.ts` to update [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md); a unit
  test fails until you do.

## Pull requests

Fill in `.github/pull_request_template.md`: list what the change does and the test that proves
each part. Update `docs/STATUS.md` and `docs/REQUIREMENTS.md` in the same pull request, and
`docs/DECISIONS.md` and `docs/ARCHITECTURE.md` when a design choice was made or changed. Commit
messages are in the imperative and name the requirement IDs they touch, for example
`Add sheet placement dialog (SHT-1, SHT-2)`.

English only. Triya Board is MIT licensed, and so are contributions to it.
