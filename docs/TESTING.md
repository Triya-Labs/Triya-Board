# Testing

Autonomous development is only as trustworthy as its checks. Every requirement gets a test that
would fail if the requirement were broken. Checks that need a person and a real device are
collected at the four gates in [MILESTONES.md](MILESTONES.md).

## Commands

| Command | What it runs |
| --- | --- |
| `npm run check` | lint, type-check, unit tests, production build |
| `npm run test` | unit tests (Vitest) |
| `npm run e2e` | end-to-end tests (Playwright) against the production build |
| `npm run e2e -- --project=webkit-ipad` | one browser project |
| `npm run golden` | PDF fidelity suite (from Phase 6) |

CI runs `check` in the `verify` job and `e2e` in the `e2e` job. Both are required to merge.

## Layers

### Unit (Vitest)

- `src/core` is pure and gets the densest coverage: revision schemes, numbering, sheet geometry,
  fit, file names, limits.
- `src/storage` runs against `fake-indexeddb`: repositories, transactions, trash, blob garbage
  collection, migrations.
- `src/smart`: generators and the reconciler, including the idempotence property test.
- Tests live next to the code as `*.test.ts`.

### End-to-end (Playwright)

Two projects, both run on every PR:

- `chromium` — desktop viewport, mouse and keyboard.
- `webkit-ipad` — iPad viewport, touch enabled. Specs for Triya Board's own screens use taps only.

Rules:

- One spec file per user flow, named after the requirement it proves, for example
  `rev-issue.spec.ts`.
- Each test starts from an empty profile. Helpers seed data through the app's own repositories.
- No fixed sleeps. Wait on visible state.
- Drawing on the canvas goes through pointer events on the real canvas, not through injected scene
  data, except when a test is about something other than drawing.

### Egress (PRV-1)

A shared Playwright fixture intercepts every request. Anything not addressed to the app's own
origin fails the test with the offending URL. It applies to every spec automatically. `blob:` and
`data:` are allowed.

### Offline (PRV-2)

A spec loads the app once, cuts the network, reloads, and completes a short flow. From Phase 7 on
it also inserts a PDF page offline; from Phase 6 on it also exports a PDF offline.

### PDF fidelity (OUT-1, OUT-5), from Phase 6

For each scene in `tests/golden`:

1. Generate the PDF with the app's engine.
2. Rasterise each page with pdf.js at 2 px per point.
3. Render the same sheet with Excalidraw's `exportToCanvas` at the same size, light theme, white
   background.
4. Compare with pixelmatch.
5. Extract text with pdf.js. Assert each text element is present as text, with the canvas's line
   breaks, and positioned within tolerance.

Starting thresholds, to be confirmed in Phase 6 and then frozen here:

| Measure | Limit |
| --- | --- |
| pixelmatch per-pixel threshold | 0.1 |
| share of differing pixels per page | ≤ 0.5 % |
| largest connected differing region | ≤ 0.05 % of the page |
| text origin offset | ≤ 0.5 pt |

A side-by-side report (canvas, PDF, difference) is uploaded as a CI artifact on every run.

Changing a threshold or removing a scene needs a DECISIONS.md entry that names the specific case.

### Plain-Excalidraw compatibility (EXP-4, ANN-3)

`bench/` mounts bare Excalidraw from the same package. Compatibility specs save a board from the
app, load the file in the bench page, and assert it loads without errors with the expected element
count and types.

### Performance (PERF-1)

- Start-up: time until the canvas accepts input, app editor versus bench page, median of several
  runs. Fails above +10 %.
- Drawing (from Phase 12): frame times during scripted strokes on a 1 000-element board. Fails
  above +10 %.
- Size budget for the initial chunk.

These are guards against regressions. The real comparison with excalidraw.com is done by hand at
M4.

### Data safety (PRD §9 guard: zero data loss)

- Every multi-record write has a test that injects a failure and asserts nothing changed.
- The migration runner has tests for success, failed verification and interruption.
- A database fixture captured after Phase 2 is opened by every later build (from Phase 12, and
  earlier if a format change is made).

## What cannot be automated

| Thing | Why | Where it is checked |
| --- | --- | --- |
| Real iPad with Apple Pencil | Canvas input is inherited from Excalidraw; emulation is not the device | M4 |
| The real folder picker | Browsers require a human gesture | M3 |
| Print quality and PDF viewers | Acrobat, Preview, printers | M2 |
| Speed against excalidraw.com | Needs the same machine, side by side | M4 |
| Whether output is "good enough to send" | Judgement | M2 |
