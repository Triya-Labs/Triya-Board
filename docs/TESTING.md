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
| `npm run golden` | PDF fidelity suite: builds the app, then compares every corpus scene's PDF with the canvas |
| `npm run golden:corpus` | writes the corpus files again after a change to `tests/golden/scenes.ts` |
| `npm run help:shots` | takes the help page's pictures again (`help/images/`, not in CI; see "The help page") |

CI runs `check` in the `verify` job, and `e2e` followed by the PDF fidelity suite in the `e2e`
job. Both jobs are required to merge.

A `changes` job runs first and decides what the pull request needs (DECISIONS D-045,
`scripts/ci-changes.ts`):

| The pull request changes | `verify` | `e2e` |
| --- | --- | --- |
| Only documentation: Markdown outside the code folders, `LICENSE`, issue templates | skipped | skipped |
| A document that code names in a string, such as `docs/DATA-FORMAT.md` | runs | skipped |
| Anything else: code, tests, configuration, lockfile, workflows | runs | runs |

GitHub counts a skipped job as a passed check, so a documentation PR merges within a minute. The
code folders are `src/`, `tests/`, `scripts/`, `config/`, `bench/` and `public/`: a README there
counts as code. When `changes` cannot list the files or fails, both jobs run in full. The same
rule keeps a documentation-only PR from building a preview and a documentation-only push to `main`
from testing and deploying staging again (the app on staging is already that one). A test that
reads a document by a path built at run time, not written out in a string, is not seen: name the
file in a string.

The browsers and the Ubuntu packages they need come from a cache (`.github/actions/browsers`,
DECISIONS D-047): a slow Ubuntu mirror once made the install take half an hour.

To run the end-to-end tests on a machine that has its own Chromium, set
`PW_CHROMIUM_EXECUTABLE=/path/to/chromium`. WebKit comes from `npx playwright install webkit`.
CI uses Playwright's own Chromium build: its headless shell for `e2e`, its full browser for
`golden`. Text is set differently in the two (whole pixels in the shell), so a PDF text check
that passes on another Chromium is worth running on Playwright's before pushing.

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
- `perf` — the start-up and drawing comparisons. It runs after the other two have finished, on its own, so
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
- Since Phase 6 a PDF's text can be read with its place and size (`textOnPage()`), and what a
  page is made of can be counted (`pageOperations()`: `constructPath` for vector shapes,
  `showText` for text, `paintImageXObject` for pictures). `chooseExportPdf()` presses "Export
  PDF" in the canvas menu, which on a board without sheets opens `casualExportDialog()`.
- PDF page insert has helpers in `tests/e2e/pdfInsert.ts`. The PDFs it inserts are made in the
  test with jsPDF (`samplePdf()` with pages of any size, `passwordPdf()`, `damagedPdf()`), never
  taken from elsewhere. `insertFromPdf()` runs the whole dialog; `pictureFacts()` reads an
  inserted picture's pixel size and file type, `storedBlobCount()` the pictures in storage,
  `stampParts()`/`stampTexts()`/`stampFrame()` the stamp. In the crop view, wait for
  `insert-crop-canvas` to have `data-drawn="true"` before drawing a region on it.
- Export, import, backup and storage have helpers in `tests/e2e/backup.ts`. `withoutSavePicker()`
  makes Chromium take the download path that Safari takes; `withFakeSavePicker()` with
  `pickedFile()` stands in for the save picker and hands back what was written. `exportedZip()`
  and `backUpEverything()` run an export and return its files (`unzip()`, `json()`), `zip()` makes
  a zip to import and `chooseZipToImport()` picks it. `mockStorageEstimate()` sets what
  `navigator.storage.estimate()` answers (on `StorageManager.prototype`, the only place WebKit
  takes it), before and after the page loads. `backupStatus()`, `storageMeter()` and
  `expectBackupState()` read the status control. The reminder test sets the clock with
  `page.clock.setFixedTime()` and reloads.
- `src/format/dataFormatDoc.test.ts` reads DATA-FORMAT.md itself: the block after
  `<!-- example-tree -->` and each JSON block after `<!-- file: path -->` must be exactly what the
  writer makes for the same fixture. Change the document and the writer together.
- The first text typed in a fresh session can keep the width it was measured with before its
  font had loaded (Excalidraw's behaviour; see STATUS, known issues). A test that works out
  where text should be takes the element's stored `x` and `width`, not a width of its own.
- Fixture files are in `tests/fixtures/`, each listed in its README with how it was made.
- Every spec imports `test` from `tests/e2e/fixtures.ts`, never from `@playwright/test`.

### The annotation tools (ANN-1, ANN-2)

`tests/e2e/annotations.ts` draws with the tools: `pickTool()`, `drawWithTool()` (a mouse drag),
`placeBalloon()` (a click, with `toolIsOn` when the tool lock keeps the tool on), `typeLabel()`
(waits for Excalidraw's text editor to have the focus, types, presses Escape) and `touchDrag()`,
which sends a finger's pointer events (`pointerType: "touch"`) to the canvas. A pointer made up
by a script cannot be captured, so `touchDrag()` lets `setPointerCapture` fail quietly for the
length of the gesture. `annotations()`, `balloons()` and `balloonNumbers()` read what was drawn;
`balloonNumbers()` reads `originalText`, since a typed-over number wraps in its circle.
Excalidraw places an arrow's label when it draws, so the label's stored `x` and `y` do not follow
a moved arrow: `inkAround()` checks where it is drawn instead, by the dark pixels of the canvas.
Excalidraw records a selection change as an undo step of its own, so the undo test undoes right
after each annotation is made, before anything else is selected.

### The library (LIB-1, LIB-2, STO-4)

`tests/e2e/library.ts` drives the library panel: `openLibrary()` (the sidebar trigger, then waits
until the panel has read the library), `closeLibrary()` (on an upright iPad the sidebar covers the
end of the board's bar, where the backup status is), `itemNames()`, `placeItem()`, `itemAction()`
(the item's "…" sheet), `renameItem()`, `addSelection()`, `importLibraryFile()` (the hidden file
input), `exportLibrary()` (the download, under the name the app gave it: WebKit's download name
has `_` for spaces) and `storedLibrary()`, which reads the `library` table. `inFreshProfile()`
opens a page in a new browser context with the project's device settings and the egress guard,
for "on another device". `tests/fixtures/excalidraw-made.excalidrawlib` is a library file in the
form excalidraw.com writes, one item without a name.
The unit test `scripts/starter-library/starter.test.ts` checks the bundled starter file against
`items.ts`; `lib-1-starter.spec.ts` has Excalidraw's own reader read it in the browser.
Excalidraw closes its sidebar on a tap outside it; the panel's dialogs carry
`data-prevent-outside-click`, which it honours.

### The folder mirror (STO-2)

A folder cannot be picked in an automated test. `tests/e2e/mirror.ts` replaces
`showDirectoryPicker` with one that answers at once with a folder of the browser's private file
system (`navigator.storage.getDirectory()`), which has the same interface, and answers
`queryPermission` and `requestPermission` from local storage so that a test can play a browser
restart ("prompt") or a refusal ("denied"). `mirrorTree()` reads the folder back, with each file's
modification time, to tell which files a run touched. The unit tests (`src/mirror/job.test.ts`) run
the job against a folder held in memory that can be case-insensitive and can fail a chosen write.
The real picker is checked by hand at M3.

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
a short flow that includes text (so a font is needed that was never requested online). Since
Phase 6 it also exports a PDF offline: the PDF engine and the font files it reads were never
asked for while online, and the PDF still has its text as text. From Phase 7 on it also inserts a
PDF page offline.

### PDF fidelity (OUT-1, OUT-5)

`npm run golden` (`playwright.golden.config.ts`, the production build) runs in the full Chromium
browser (`channel: "chromium"`), not in the headless shell the end-to-end tests use: the shell
sets text on whole pixels, which desktop Chrome does not, and the limits were frozen on
fractional text (D-031). The corpus is
23 scenes (two for PDF page insert since Phase 7, two for the annotation tools since Phase 10, one for the starter library since Phase 11) in `tests/golden/corpus`, listed with what each covers in
[tests/golden/README.md](../tests/golden/README.md). For each scene:

1. Open the scene as a board and generate the PDF with the app's engine, wired to the canvas
   exactly as the app wires it (`window.__triyaPdf`, there only under the tests).
2. Rasterise each page with pdf.js at 2 px per point.
3. Render the same sheet with Excalidraw's `exportToCanvas` at the same size, light theme, white
   background.
4. Compare the two pictures with pixelmatch: the share of differing pixels, and the largest patch
   of differing pixels that touch.
5. Compare the amount drawn where each element is: the darkness of the pixels inside the
   element's box, canvas against PDF. This is what notices a thin line or a line of text that is
   missing, which changes too little of a whole page for step 4.
6. Extract text with pdf.js. Every line of every text element must be in the PDF as real text,
   broken where the canvas breaks it, starting where the canvas draws it. This holds for text
   that is drawn as a picture too: its text lies under the picture.
7. Check which elements were drawn as pictures. Only three scenes may hold any (`other-scripts`,
   `images`, `opacity-rotation`), and only for the reasons written in `src/pdf/fidelity.ts`.

The limits, frozen in Phase 6 (`tests/golden/thresholds.ts`; how they were set: DECISIONS D-031):

| Measure | Limit | Measured on `vector-1` |
| --- | --- | --- |
| pixelmatch per-pixel threshold | 0.1 | |
| share of differing pixels per page | ≤ 0.5 % | 0.000 to 0.251 % |
| largest connected differing region | ≤ 0.05 % of the page | up to 0.019 % |
| text origin offset | ≤ 0.5 pt | up to 0.014 pt |
| difference in the amount drawn where one element is | ≤ 30 % | up to 22 % (hatched fills) |

Changing a limit or removing a scene needs a DECISIONS.md entry that names the specific case.

**pdf.js puts pictures on whole pixels.** When it draws an upright picture it rounds the
picture's edges to whole pixels of its canvas; the canvas's own picture does not. A large picture
whose edges fall between pixels is then drawn up to half a pixel taller or wider, and a long line
in it differs along its whole length. That is a difference in the reader, not in the PDF. So the
scenes with page-sized pictures (`pdf-reference-images`, `pdf-sheet-background`) use paper that
is a whole number of pixels at 2 px per point (Tabloid, Letter: A4 is 1190.6 px tall) and put
their pictures' edges on whole pixels. Shubham chose this on 2026-12-06 (D-033), with the check's
code and limits unchanged. A new scene with a large picture must do the same.

**The suite is tested too.** `tests/golden/defects.spec.ts` compares the PDF of one scene with
the canvas's picture of a board that differs from it in one thing, fifteen times over: a shape,
an arrow or a thin dashed line that is missing, a shape moved by 3 pt, in another colour, without
its fill or its hatching, at twice the stroke width; text that is missing, at another size, 1 pt
to the side or below, with one wrong character, or broken at another place. Each is a defect an
engine could have, and each must fail the checks above, while the unchanged scene passes. The
drawing defects must fail the pixel or ink limits, the text defects the text check. Text at
another size is held to the text check (its ink changes by only about the limit; D-031).

**What the suite does not see:**

- A dash pattern on a single thin line: drawn solid, such a line differs from the dashed one by
  about a fifth of its ink, inside the 30 % the hatched fills need. Dashed shapes with a wider
  stroke, and dashes that are missing altogether, are seen.
- A line of text that runs past the sheet's edge is cut there on the canvas (SHT-6) and pdf.js
  leaves the cut part out of what it extracts. For such a line the suite accepts the part that
  is on the page.
- How Acrobat, Preview or a printer draw the file. pdf.js is the only reader in the suite.
  Checked by hand at M2.
- WebKit. The suite compares a browser's PDF with the same browser's canvas and runs in Chromium.
  That the engine makes real text and vector shapes on WebKit is checked end to end
  (`out-1-vector-pdf.spec.ts` on `webkit-ipad`).

A side-by-side report (canvas, PDF, difference, and the numbers for every page) is written to
`golden-report/` and uploaded as the CI artifact `golden-report` on every run of the `e2e` job,
and as `golden-report-main` when `main` is tested after a merge.

Beside the suite, end to end on both browsers: `out-1-vector-pdf.spec.ts` (an issued PDF has its
lines as text where the canvas has them and holds no picture; text with an emoji is one picture
with its text under it), `out-4-casual-export.spec.ts`, and the unit tests in `src/pdf` (the
operator stream around a raster element, pictures embedded once, the font metric test).

### Plain-Excalidraw compatibility (EXP-4, ANN-3)

`bench/` mounts bare Excalidraw from the same package. Compatibility specs save a board from the
app, load the file in the bench page, and assert it loads without errors with the expected element
count and types.

`exp-4-plain-excalidraw.spec.ts` (Phase 3) makes a board with sheets through the app's screens,
writes what the device holds for it into the plain `.excalidraw` file format, drops the file on the bench page and checks: the same elements in the
same order, the sheets as frames with their names, the drawing still on its sheet, the metadata
untouched, the names shown on the canvas, and no error from the moment the file is dropped. Under
the tests the bench exposes its Excalidraw API as `window.__benchApi`. Since Phase 4 the board's
sheets carry title strips, and the spec also checks that plain Excalidraw shows each strip as
what it is made of: locked rectangles, lines and text, grouped, on the sheet's frame, saying what
the board said.
Since Phase 8 a second test exports a board with a picture and a revision through the app's own
zip export and drops every `.excalidraw` in it, draft and frozen revision, on the bench page: each
loads with no error, its picture's file is there, and the picture is drawn (dark pixels in its
box on the canvas; plain Excalidraw leaves an image's `status` at `pending`, so that is not
checked).
`ann-3-plain-excalidraw.spec.ts` (Phase 10) draws all four annotations with the tools and drops
the stored board on the bench page: arrows with their heads, the dimension's label bound to its
arrow, the leader's note in its group, the cloud as one closed line, balloons as ellipses with
their numbers bound inside, nothing locked, the metadata untouched and no error.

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
- PDF time (from Phase 6): the same board, three sheets and 500 shapes, is made into a PDF twice
  in a fresh session. The first PDF, which includes fetching the engine and the font files, must
  take no longer than 5 s (`PDF_BUILD_MAX_MS`); the second is reported beside it. About 0.6 s
  and 0.25 s on the development machine.
- Start-up with a folder mirror linked (from Phase 9): two contexts hold the same board, one with
  a mirror linked to a folder of the private file system; their warm reloads alternate and the
  medians are compared, with the same +10 % limit. A linked folder cannot be carried into a fresh
  context, so this one compares warm reloads with each other rather than with the bench page.
- The checks run one after the other, never side by side.
- Drawing (from Phase 12): the stored board is 1 000 shapes on three sheets with their strips,
  brought in the same way. The app is measured as on a later visit: in each fresh context it
  first waits until its offline copy is saved, then reloads (D-043). With the view zoomed to fit
  and at rest, a freehand stroke and a pan
  are driven with one synthetic pointer event per animation frame, 120 frames each, and Chrome's
  count of main-thread work (`TaskDuration`, over CDP) is divided by the frames. App and bench
  alternate, nine runs each; the medians are compared and fail above +10 %
  (`MAX_DRAWING_WORK_RATIO_VS_PLAIN_EXCALIDRAW`). The time between frames is reported beside it;
  it is 16.7 ms for both at the screen's refresh rate and says nothing (D-041).
- Size budget for the app shell (`npm run size`, part of `check`). It also fails if Excalidraw is
  ever loaded unconditionally.

These are guards against regressions. The real comparison with excalidraw.com is done by hand at
M4.

### Data safety (PRD §9 guard: zero data loss)

- Every multi-record write has a test that injects a failure and asserts nothing changed.
- The migration runner has tests for success, failed verification and interruption.
- A database fixture captured from the Phase 2 build is opened by every later build
  (`tests/e2e/sto-7-upgrade.spec.ts`, from Phase 12). `tests/fixtures/phase-2-database/` holds the
  capture (every IndexedDB database with its stores, indexes and records, and `localStorage`) and
  the spec that made it by using the Phase 2 build like a person. The test writes it into a fresh
  browser on the app's origin from a blank page the test serves itself, then opens the app and
  checks every record is unchanged, the tree and its folds, a board with its picture, editing,
  and the Trash. The Trash dates are moved forward to the age they had when captured. The
  browser's clock is set to an hour after the capture, so the captured work never looks a week
  old and the backup reminder (a dialog on an iPad) stays away whatever day the check runs.

### New versions (ARCHITECTURE §11)

`update-prompt.spec.ts` needs to "deploy" while the app is open. Each of its tests serves `dist/`
from its own small server (`tests/e2e/distServer.ts`) that can start sending a changed service
worker, so one test's deployment cannot disturb another. One test draws a moment before pressing
"Reload to update" and finds the stroke after the reload. Another drops the first request to
take over, as Chrome can (D-089), and expects the page to ask again and reload.

### Output and backup (from Phase 20)

`tests/e2e/ui-15-output.spec.ts`, `ui-16-revisions.spec.ts` and `ui-17-backup.spec.ts`. Helpers:
`exportCurrentPdf` in `tests/e2e/revisions.ts` reads the Working draft's button and, for a draft,
goes through the draft preview (`downloadFromDraftPreview`); `revisionAction` presses a row's own
buttons (`open`, `export`) or picks from its "…" menu (`menu-revision-<action>`);
`chooseImport(page, "zip" | "folder")` in `tests/e2e/backup.ts` uses the dialog's import menu.
The popover's "Download backup ZIP" needs `withoutSavePicker` on Chromium, like every export.

### Tablet (PRD §2, from Phase 12)

- `tablet-five-flows.spec.ts` (iPad WebKit only) does the five flows of the tablet acceptance test:
  quick sketch, place a sheet, issue a revision, export the PDF, insert a PDF page. `touchOnly()`
  in `tests/e2e/touch.ts` makes every keyboard and mouse call of the test throw and records key
  events reaching the page; canvas strokes are synthetic touch and pen pointer events
  (`strokeOnCanvas`), tools are tapped (`tapTool`).
- `tablet-touch-audit.spec.ts` (iPad WebKit only) opens every Triya Board screen and dialog and
  checks that each visible control is at least 44 × 44 px by touch and that each dialog fits 768 × 1024 in
  both orientations (`tests/e2e/touchAudit.ts`). It checks the upright layout: the document island's
  own row under the canvas, the PDF button, the backup status and view group in Excalidraw's
  bottom row, and the backup status under the open library.
- `src/ui/noHoverOnly.test.ts` fails when a `:hover` rule in the app's CSS shows or hides
  anything.
- Since Phase 13 a control is a 44 px target by touch and 36 px with a mouse (D-050). Specs that
  check a control's size ask `minTarget(page)` (`tests/e2e/touchAudit.ts`): 44 on `webkit-ipad`,
  36 on `chromium`. The iPad touch audit stays at 44 px.
- `phone-notice.spec.ts` gives every iPad size, in both orientations, the app and not the notice.

### Design system (from Phase 13)

- `scripts/lint-css-tokens.ts` (in `npm run lint`, rule and test in `scripts/cssTokens.ts`):
  no colour, font family or px radius outside `src/ui/tokens.css`.
- `src/ui/tokens.test.ts`: every Excalidraw variable the tokens read exists in its stylesheet;
  text colours meet AA (4.5:1) and control outlines 3:1 on every surface, light and dark; control
  sizes match `limits.ts`. `src/ui/icons.test.ts`: every planned icon, its grid and stroke.
  `src/ui/kit/*.test.ts`: roving focus, popover placement, focus rules, long press, names, the
  Escape order of overlays.
- `ui-tokens.spec.ts`: the rail, the document island and the view group have Excalidraw's
  island background, shadow, corners and font, light and dark; control heights per input.
  `ui-zones.spec.ts`: Triya Board's surfaces (document island, PDF menu, view group, rail,
  first-use cue, instruction line, toasts) overlap nothing of Excalidraw's or each other at the
  seven viewports, with a 70-character title, an annotation tool active and the dock open on
  every tab or pinned (Phase 21 adds the Explorer). `ui-dialogs.spec.ts`: dialogs on a board and on Home are
  named, have a ×, close with ×, with Escape inside and with Escape from the page, give focus
  back, and keep the footer on one row at 1024 × 768 and on an upright iPad; the Move dialog with
  nowhere to go is the regression case. `ui-startup.spec.ts`: the first frame (a
  `requestAnimationFrame` hook from `addInitScript`) has the remembered theme and the skeleton.
  `ui-gallery.spec.ts`: the gallery at `BENCH_URL/dev/gallery/`, its keyboard behaviour, and that
  `dist` has no gallery.

### The dock (from Phase 15)

- `src/excalidraw/dock.test.ts`: when the dock is closed, over the canvas or docked; tab names
  and labels; the remembered tab and pin. `src/features/sheets/labels.test.ts`: paper chips, the
  strip's source line, the author line, where a dragged row lands. `src/pdf-insert/summary.test.ts`.
- Helpers in `tests/e2e/dock.ts`: `openDockTab(page, tab)`, `closeDock`, `pinDock`, `dockMode`
  (from the canvas test hook). `openLibrary`, `openSheetList`, `openRevisionList` open their tab;
  `placeSheet` and `fitToDrawing` close the dock again when they opened it. Tests set the
  viewport to choose overlay or docked, never a class (Excalidraw docks above 1229 px of canvas).
- `ui-11-dock.spec.ts`: Sheets → Library → Revisions → Find, one body shown and only it in the
  tab order, over the canvas and pinned; Escape order and focus back to the launcher; scroll and
  the board's selection kept across tabs; the Library tab (UI-13). `ui-12-sheets-tab.spec.ts`:
  Fit to drawing, paper and strip radio groups by role, paper chips, reordering by buttons and by
  the handle (mouse and touch), and no label cut off in the dock or its dialogs at the seven
  viewports. `ui-zones.spec.ts` checks every tab over the canvas and the rail beside a pinned dock.

### Board thumbnails (from Phase 18)

- `src/storage/thumbnailsRuntime.test.ts`: the table comes from a version step; records captured
  from a version-1 database open unchanged; a build that does not know the table still opens,
  reads and writes; no backup note and no mirror signal; the Trash keeps a trashed board's
  picture and empties it with the board. `src/format/thumbnailsExcluded.test.ts`: export, mirror
  targets and search are identical before and after every board has a picture.
  `src/features/thumbnails/*.test.ts`: the maker (hash, 10 s rule, pointer, blank, too large,
  storage full), the backfill (ten a visit, order, stop on leaving Home) and the pointer watch.
- `ui-19-thumbnails.spec.ts`: the picture is stored for the saved draft hash and decoded to check
  it is drawn; not remade for a save of the view; no work while the pointer is held (the app
  records every job in `window.__triyaThumbnails` when `__TRIYA_E2E__` is set: start, end, whether
  a pointer was down or went down); Empty Trash removes it; Home makes ten a visit and a direct
  board start none; a board from a file gets its picture on Home; the gallery shows a picture
  from `blob:`, through the dark filter, and the missing and blank states.
- The drawing check of PERF-1 runs with thumbnails on: the picture of the measured stroke is due
  during the pan, while the pointer is down, and waits until after the measurement.
### The Explorer (from Phase 16)

- `src/core/explorer/explorer.test.ts`: order, filter, selection, the keyboard reducer and
  type-ahead, move and trash plans (two projects, a folder with its own child, into itself, a
  cycle in stored data, a name taken), and the scale check (5 000 boards in 1 000 folders, 20
  deep: rows under 200 ms, a key under 16 ms). `src/storage/explorer.test.ts`: many-item moves
  and deletes are one transaction (a write failing half-way leaves everything; a destination
  trashed by a second storage on the same database is refused), Undo's inverses, folder names,
  Duplicate, revision chips.
- `tests/e2e/explorer.ts` has the keyboard, selection and toast helpers; rows, the row menu
  (`rowAction(page, kind, name, action)` presses `menu-<action>` in `tree-menu`) and inline name
  fields (`newItemField`, `keepInlineName`) are in `home.ts`. `createBoard` names the board in
  place and, when a number other than the suggested one is asked for, sets it in "Title and
  number" afterwards (D-068).
- `tree-2-inline`, `tree-3-select-move`, `tree-5-trash`, `tree-6-keyboard` and `tree-11-live`
  cover the flows by keyboard alone (desktop) and by touch alone (`touchOnly` on the iPad). A
  long press is sent as touch pointer events on the row, as iPad Safari sends them.
- The touch audit measures a menu one frame after the window changes size, because a menu is
  placed by script (kit Popover) and a measurement in between sees the old place.
- Drag and drop (Phase 17): `tests/e2e/drag.ts` drags with the mouse (`mouseDragStart`,
  `mouseDragTo`) or with a finger in steps (`touchDragStart` holds for 400 ms or more,
  `touchDragTo` sends a `touchmove` before each pointer move, `touchDragEnd`); `dragHand(page,
  touch)` gives the same three steps for either, so one spec runs the mouse on `chromium` and a
  finger on `webkit-ipad`. The window may not be shorter than 600 px (the phone notice): a tall
  tree is made with more folders, not a smaller window.
- The desktop rules (D-048): `tests/e2e/tree-desktop.spec.ts`. A click on a row's `tree-toggle`
  chooses a project or folder (and opens it if folded); fold with its `tree-fold` chevron. After
  a folder is made the place it went into keeps the keyboard and the selection. The empty space
  under the rows is `tree-tail`; Home's tree pane can be scrolled by what was made before, so a
  drag spec scrolls `home-tree` to the top before it picks a row up.

### Home (from Phase 19)

`tests/e2e/ui-18-home.spec.ts` (UI-18). Helpers in `tests/e2e/home.ts`: `showTree` opens the left
pane where it is a drawer (an upright iPad) and is called by `gotoHome` and `leaveBoard`, so
specs that use the Explorer run unchanged on `webkit-ipad`; `homeMenuAction(page, id)` picks
from the header's "…" menu (`about`, `install`, `feedback`, `theme-light|dark|system`);
`boardLinks` are the main pane's board links (`board-link` in cards and register rows,
`search-hit` while searching). `tests/e2e/homeScene.ts` builds a small library with issued,
changed, never issued and blank boards. A window shorter than 600 px is a phone (the notice
covers everything): resize to 600 at least.

### The Explorer in the editor (from Phase 21)

`tests/e2e/tree-14-explorer-editor.spec.ts` (TREE-14); helpers in `tests/e2e/editorExplorer.ts`:
`openExplorerPanel` (the island's button), `panelRow`, `currentRow` (the board row marked open),
`openFromPanel` (opens a board and waits for its canvas), `quickOpen`, `quickOpenOptions`.
`ui-zones.spec.ts` checks the open panel against every surface at the seven viewports, with a
toast and with Excalidraw's shape properties showing. Draw right of x 0.62 while the panel is
open: on an upright iPad the panel and Excalidraw's shape properties beside it take the left of
the canvas. Board names in the tree include the number ("PS-001 Inlet manifold"), and a project
prefix needs its dash ("PS-").

### Release (from Phase 12)

- `prv-2-installable.spec.ts` asks Chrome (over CDP, in a persistent profile) for its
  installability errors and manifest errors, and expects none. Lighthouse 12 no longer has a PWA
  audit.
- `prv-3-about.spec.ts`: feedback, About, the install offer and the iPad install guidance.
- `scripts/notices.test.ts` fails when `THIRD-PARTY-NOTICES.md` no longer matches the lockfile.

### The help page (HELP-1 to HELP-4)

- `src/ui/helpPage.test.ts` reads `help/index.html` as text: its sections are `HELP_SECTIONS`
  (`src/core/help.ts`) in order, its contents list them, every `#` link lands, the only link
  away is Excalidraw's documentation (new tab, `noopener noreferrer`), nothing loads from another
  origin, the only script is `public/help-theme.js`, and every picture in `help/images/` is shown
  with `width` and `height` at half its pixel size.
- `tests/e2e/help-1-page.spec.ts`: the help button and its menu, Excalidraw's "?" hidden,
  "Keyboard shortcuts" and the ? key, the new tab from the editor, the canvas menu, Home and
  About, every picture loading, the theme, offline after one visit, and the Report bugs link
  against `VITE_FEEDBACK_EMAIL` (CI builds with it set; a local build has none).
- **Retaking the pictures:** `PW_CHROMIUM_EXECUTABLE=… npm run help:shots` builds the app and runs
  `tests/help/shots.spec.ts` with `playwright.help.config.ts` (Chromium only, 1280×800 at 2×, the
  issue preview at 1280×1160). It reuses the e2e helpers to make the scenes, so it breaks when a
  flow changes, as a test would. Afterwards set each changed picture's size on the page; the unit
  test says which. Check the pictures by eye: a toast or tooltip can land in one
  (`clearToasts`, `still`).

## What cannot be automated

| Thing | Why | Where it is checked |
| --- | --- | --- |
| Real iPad with Apple Pencil | Canvas input is inherited from Excalidraw; emulation is not the device | M4 |
| The real folder picker | Browsers require a human gesture | M3 |
| Print quality and PDF viewers | Acrobat, Preview, printers | M2 |
| Speed against excalidraw.com | Needs the same machine, side by side | M4 |
| Whether output is "good enough to send" | Judgement | M2 |
