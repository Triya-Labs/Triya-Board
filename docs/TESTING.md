# Testing

Autonomous development is only as trustworthy as its checks. Every requirement gets a test that
would fail if the requirement were broken. Checks that need a person and a real device are
collected at the four gates in [MILESTONES.md](MILESTONES.md).

## Commands

| Command | What it runs |
| --- | --- |
| `npm run check` | lint (with dependency rules), type-check, unit tests, production build, size budget |
| `npm run test` | unit tests (Vitest) |
| `npm run e2e` | end-to-end tests (Playwright) against the production build |
| `npm run e2e -- --project=webkit-ipad` | one browser project |
| `npm run golden` | PDF fidelity suite (from Phase 6) |

CI runs `check` in the `verify` job and `e2e` in the `e2e` job. Both are required to merge.

To run the end-to-end tests on a machine that has its own Chromium, set
`PW_CHROMIUM_EXECUTABLE=/path/to/chromium`. WebKit comes from `npx playwright install webkit`.

## Layers

### Unit (Vitest)

- `src/core` is pure and gets the densest coverage: revision schemes, numbering, sheet geometry,
  fit, file names, limits.
- `src/storage` runs against `fake-indexeddb`: repositories, transactions, trash, blob garbage
  collection, migrations.
- `src/smart`: generators and the reconciler, including the idempotence property test.
- Tests live next to the code as `*.test.ts`.

### End-to-end (Playwright)

Three projects, all run on every PR:

- `chromium` — desktop viewport, mouse and keyboard.
- `webkit-ipad` — iPad viewport (810 × 1080, portrait), touch enabled. Specs for Triya Board's own
  screens use taps only (the `press()` helper taps on touch projects and clicks elsewhere).
- `perf` — the start-up comparison. It runs after the other two have finished, on its own, so
  parallel tests do not disturb the timings.

Rules:

- One spec file per user flow, named after the requirement it proves, for example
  `rev-issue.spec.ts`.
- Each test starts from an empty profile. Helpers seed data through the app's own repositories.
- No fixed sleeps. Wait on visible state. That includes keyboard focus: an Excalidraw dialog takes
  focus a moment after it appears and only handles Escape once it has, so wait for focus inside
  `.Modal` before pressing it.
- Drawing on the canvas goes through pointer events on the real canvas, not through injected scene
  data, except when a test is about something other than drawing. Helpers are in
  `tests/e2e/canvas.ts`. Keep test drawings in the right half of the canvas: on a portrait iPad
  Excalidraw's properties panel covers the left quarter while a tool is active.
- Tests read the canvas through `window.__triyaCanvas`, which the app exposes only when the
  fixture has set `window.__TRIYA_E2E__`.
- `openEditor()` and `waitForCanvas()` return when the canvas shows its board *and* the board is
  open in storage. On a first launch the canvas is on screen earlier than that
  (`waitForCanvasOnScreen()`), which only the test of that moment needs.
- A test that changes the drawing and then reloads or leaves wraps the change in
  `andWaitForSave()`. It waits until the autosave has written once more *and* the stored draft
  holds the elements the canvas shows, at the versions the canvas has. The count alone is not
  enough: an action of several steps can have its first step saved while the last is still
  waiting out the autosave's delay. A test that needs something particular in storage can also
  wait for exactly that, as `waitForStoredSheets()` does.
- A drag on the canvas goes through `dragPointer()` (`drawShape()`, `dragOnCanvas()` and
  `dragInDrawing()` use it), never through bare `page.mouse` moves followed by `mouse.up()`.
  Excalidraw takes pointer moves once per screen frame and, of the moves that reach it within one
  frame, uses the first. Playwright can send a whole drag within one frame of a busy browser, and
  when that frame is drawn just before the release the drag ends one step after its start.
  `dragPointer()` sends the last move in a frame of its own and lets go on that.
- A helper that reads the canvas throws while there is no canvas, and `expect.poll` does not
  retry a throw. Where the canvas is being replaced (after "Restore into this board"), poll with
  a read that answers "not yet" instead.
- `openEditor()` and `waitForCanvas()` also wait for the sheet tools, which are fetched after the
  canvas has painted. The canvas menu has all its entries from then on.
- Sheets are driven through the helpers in `tests/e2e/sheets.ts`. Places on the canvas are given
  in drawing units and turned into screen pixels by `onScreen()`, so a spec reads the same on
  both viewports. After a sheet was placed, fitted or jumped to, the view is animated: wait with
  `sheetInView()` before working out a place on the screen. Waiting for the view to "stop
  moving" is not enough, because in WebKit the animation can take most of a second to start.
- A shape that was just drawn is selected, and a selected shape is resized by its edges. Select
  nothing (a click on a bare place) before dragging a shape by its outline.
- **Title strips** (from Phase 4). Every sheet gets a strip, so a board with a sheet holds some
  fifteen elements nobody drew. Specs about sheets and drawings read the canvas with
  `drawnTypes()` and `drawnValues()` (`tests/e2e/sheets.ts`), which leave strip parts out;
  `elementTypes()` still lists everything. Specs about strips use `tests/e2e/strip.ts`:
  `stripParts()`, `stripFields(page, sheetId)` (`{ title: "…", sheet: "1 of 2" }`),
  `chooseStripVariant()`, and `waitForStoredStrips()` before a reload or before reading the
  stored draft. A strip can reach the canvas a moment after its sheet (its text waits for the
  font), so poll for it.
- **The author question** (TTL-3) comes up once on a device, with the first strip, in the same
  step that places the sheet. `placeSheet()` skips it unless told `{ authorPrompt: "leave" }`. A
  spec that gets its first sheet another way (the sheet list's own button, a dropped file, Fit,
  switching the strip on) calls `skipAuthorPrompt()` or `answerAuthorPrompt()` itself.
- `openEditor()` and `waitForCanvas()` also wait until the board's strip data has been read
  (`strip-ready`). From then on a new sheet has its strip in the step that places it.
- Storage is inspected through the app's own database from inside the page (`storedRows()` in
  `tests/e2e/home.ts`), never changed behind the app's back. The one exception stands in for data
  written by a later version of the app: the Trash entry of an unknown kind in
  `trash-1-trash.spec.ts`.
- The home screen, the project tree and the Trash are driven through the helpers in
  `tests/e2e/home.ts`, which tap and type like a person. Files and clipboard contents reach the
  app as the browser delivers them: `dropFiles()`, `pasteImage()` and `pasteText()` in
  `tests/e2e/canvas.ts`.
- A test that needs another date sets it with `page.clock.setFixedTime()` only after everything
  that has to be saved is saved: the autosave's debounce stands still while the date does.
- Folding a project or folder shows at once and is written to `settings` a moment later. A test
  that folds and then reloads calls `waitForFoldedCount()` first; without it the reload can win
  the race on a busy machine.
- Revisions and PDFs have helpers in `tests/e2e/revisions.ts`. `issueRevision()` runs the whole
  flow; `boardWithSheet()` and `changeDrawing()` set a board up for it. A PDF is read back in the
  test process with pdf.js (`readPdf()`: pages, sizes, real text, properties), the stored one
  from the app's database (`storedBlob()`), an exported one from the browser's download
  (`downloadFrom()`, which reads the file name where the app hands it to the browser, because
  WebKit renames the file on disk). What a page looks like is read from the issue preview, which
  is the generated PDF drawn by pdf.js (`previewPagePixels()`).
- The issue dialog's fields are `issue-label`, `issue-date` and `issue-description`; the
  revision list uses `revision-…`. Wait for `waitForRevisions()` before using either.
- Fixture files are in `tests/fixtures/`, each listed in its README with how it was made.
- Every spec imports `test` from `tests/e2e/fixtures.ts`, never from `@playwright/test`.

### Egress (PRV-1)

A shared Playwright fixture (`tests/e2e/fixtures.ts`) watches every browser context. It applies to
every spec automatically and fails the test, naming the URL, when the browser:

1. requests anything not addressed to the app's own origin (`blob:` and `data:` are allowed),
2. opens a WebSocket to another origin, or
3. reports a Content-Security-Policy violation. The CSP blocks off-origin requests before they are
   sent, so the network never sees them; the violation report is how they show up.

The fixture listens rather than intercepts, so it does not change how the browser loads the app.
`prv-1-egress.spec.ts` contains tests of the guard itself: it must catch a `fetch` and a WebSocket
to another origin, with and without the CSP in the way.

### Offline (PRV-2)

A spec loads the app once, waits for the service worker, cuts the network, reloads, and completes
a short flow that includes text (so a font is needed that was never requested online). From Phase 7 on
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

`exp-4-plain-excalidraw.spec.ts` (Phase 3) makes a board with sheets through the app's screens,
writes what the device holds for it into the plain `.excalidraw` file format (the app's own
export arrives in Phase 8), drops the file on the bench page and checks: the same elements in the
same order, the sheets as frames with their names, the drawing still on its sheet, the metadata
untouched, the names shown on the canvas, and no error from the moment the file is dropped. Under
the tests the bench exposes its Excalidraw API as `window.__benchApi`. Since Phase 4 the board's
sheets carry title strips, and the spec also checks that plain Excalidraw shows each strip as
what it is made of: locked rectangles, lines and text, grouped, on the sheet's frame, saying what
the board said.

### Performance (PERF-1)

- Start-up: time until the canvas accepts input, app editor versus bench page. Each measurement is
  a cold start in a fresh browser context; app and bench alternate; the first pair is discarded;
  the medians of 25 runs are compared. Fails above +10 % (`core/limits.ts`). The timings are
  attached to the test report.
- Start-up with a drawing (from Phase 3): the same comparison for a board with three sheets and
  500 shapes (`tests/e2e/sheetBoard.ts` generates the drawing). The app is given the board in its
  database (brought in once as a dropped file, then handed to each fresh context as storage
  state); the bench is given the same file in local storage, which it reads only under the
  tests. Measured is the moment the drawing is on the canvas: two animation frames after the
  page holds all its elements. The report also says when the app's sheet layer was up. Since
  Phase 4 the stored board's sheets have title strips; the bench is given the drawing as the app
  stores it, strips included, so both pages put the same elements on the canvas.
- The two checks run one after the other, never side by side.
- Drawing (from Phase 12): frame times during scripted strokes on a 1 000-element board. Fails
  above +10 %.
- Size budget for the app shell (`npm run size`, part of `check`). It also fails if Excalidraw is
  ever loaded unconditionally.

These are guards against regressions. The real comparison with excalidraw.com is done by hand at
M4.

### Data safety (PRD §9 guard: zero data loss)

- Every multi-record write has a test that injects a failure and asserts nothing changed.
- The migration runner has tests for success, failed verification and interruption.
- A database fixture captured after Phase 2 is opened by every later build (from Phase 12, and
  earlier if a format change is made).

### New versions (ARCHITECTURE §11)

`update-prompt.spec.ts` needs to "deploy" while the app is open. Each of its tests serves `dist/`
from its own small server (`tests/e2e/distServer.ts`) that can start sending a changed service
worker, so one test's deployment cannot disturb another.

## What cannot be automated

| Thing | Why | Where it is checked |
| --- | --- | --- |
| Real iPad with Apple Pencil | Canvas input is inherited from Excalidraw; emulation is not the device | M4 |
| The real folder picker | Browsers require a human gesture | M3 |
| Print quality and PDF viewers | Acrobat, Preview, printers | M2 |
| Speed against excalidraw.com | Needs the same machine, side by side | M4 |
| Whether output is "good enough to send" | Judgement | M2 |
