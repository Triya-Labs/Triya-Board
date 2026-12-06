# Phase 6 — PDF export

**Goal.** PDFs that an engineer can send without the output being questioned: vector wherever it
matches the canvas, real searchable text always, raster only for the specific element that cannot
be matched.

**Requirements.** OUT-1, OUT-4, OUT-5 (and re-verification of OUT-2, OUT-3, REV-2, REV-9).

**Depends on.** Phase 5.

**Read first.** ARCHITECTURE §8 (all), §14. TESTING.md §"PDF fidelity".

## In scope

1. **Golden harness first.** Build `tests/golden` before the emitters:
   - a corpus of `.excalidraw` scenes, each with at least one sheet
   - for each scene: generate the PDF, rasterise each page with pdf.js at a fixed scale, render the
     same sheet with `exportToCanvas`, compare with pixelmatch against a threshold
   - extract text with pdf.js and assert every text element is present as text, with the same line
     breaks, and with its origin within a tolerance of the canvas position
   - a report (HTML or images) of canvas, PDF and diff side by side, uploaded as a CI artifact
   - The harness must run against the Phase 5 raster engine and pass the pixel part before any
     vector work starts. This proves the harness.
2. **Corpus coverage** (minimum): every element type; both styles (clean and hand-drawn);
   every fill style; stroke styles and widths; rounded and sharp corners; arrows with every
   arrowhead and with bound labels; elbow arrows; text in every bundled font, each alignment,
   multi-line, wrapped in a container, rotated; opacity; rotated shapes; images (PNG, JPEG, SVG,
   cropped, rotated); free-draw strokes; frames inside sheets; elements crossing the sheet edge;
   a title strip in each variant; sheet scale *k* > 1; non-Latin text and emoji.
3. **Text emitter:** real text, embedded subset fonts, lines taken from the element's wrapped text,
   positions from Excalidraw's layout values. Fonts for the PDF are the WOFF2 files the canvas
   itself uses, read on demand from the app's own origin, precached (ARCHITECTURE §8.2, D-030;
   this replaced the first plan of shipping a TTF per family). Helvetica maps to Liberation Sans.
4. **Font metric test:** for each bundled font file, compare the outlines and advance widths of
   the font as it is embedded in the PDF with the font the canvas uses. A mismatch fails the
   build.
5. **Vector emitter:** per element (or per run of adjacent vector-safe elements), the library's
   `exportToSvg` output drawn with svg2pdf.js at the element's place in z-order.
6. **Fidelity table** (`pdf/fidelity.ts`): decides text, vector or raster per element from its type
   and properties. Start with everything on raster except text; move a case to vector only when its
   corpus scenes pass. Document each case that stays raster and why, in the table itself.
7. **Missing glyphs:** an element whose text cannot be drawn with the embedded fonts is rasterised
   and gets an invisible text layer with the same content.
8. **Engine id** becomes `vector-1`. Existing `raster-1` revisions are untouched: stored PDFs are
   records and are never regenerated.
9. **Casual export** (OUT-4): for a board without sheets, "Export PDF" offers fit-everything or the
   current selection, with a paper size and orientation. Not a revision; not stored.
10. **Preview polish** (REV-2): zoom and page navigation in the preview that work by touch.

## Out of scope

Preserving vectors or text of inserted PDF pages (PRD non-goal; inserted pages are images).
Self-restoring PDFs (future scope).

## Done when

- [ ] The golden suite passes in CI for the whole corpus, with thresholds written in TESTING.md.
- [ ] For every corpus scene, every text element is extractable as text with the canvas's line
      breaks (OUT-1). Zero exceptions other than the invisible-layer case, which is also extractable.
- [ ] The fidelity table sends at least these to vector in both styles: rectangle, diamond,
      ellipse, line, arrow, free-draw. Any that stays raster has a written reason and a DECISIONS.md
      entry.
- [ ] Unit: the raster fallback affects only the element concerned; neighbours stay vector
      (assert on the PDF's operator stream or object list).
- [ ] The font metric test passes for every bundled family.
- [ ] Unit: images are embedded once per document even when used on several sheets.
- [ ] E2E: casual export of a sheetless board with fit-everything, and with a selection.
- [ ] E2E: issue a revision → the stored PDF's `pdfEngine` is `vector-1`; text in it is selectable
      (extracted with pdf.js in the test).
- [ ] PDF generation for a 3-sheet, 500-element board completes within 5 seconds in CI.
- [ ] The PDF engine and fonts are not in the initial chunk (size budget still passes).
- [ ] The golden report artifact is attached to the CI run and linked in the PR.

## Gate

This phase ends at **M2**. Open the gate issue and stop.

## Pitfalls

- Pixel comparison of anti-aliased vector output never matches exactly. Compare at a modest scale,
  allow a small per-pixel tolerance, and bound the fraction of differing pixels. Tune the numbers
  once, write them down, and do not loosen them later to make a failing case pass.
- Hand-drawn shapes depend on each element's `seed`. Use the library's own SVG; do not re-run
  rough.js yourself.
- svg2pdf.js supports a subset of SVG. Expect trouble with masks, patterns and filters; that is
  exactly what the fidelity table and the raster emitter are for.
- Text baseline: Excalidraw positions text by its top and line height; PDF positions by baseline.
  Use the font's ascender, the same way the library does for SVG export.
- Do not rasterise text to make a diff pass. Text is always real text.
