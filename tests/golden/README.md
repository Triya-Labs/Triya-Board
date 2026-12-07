# The PDF fidelity suite

`npm run golden` makes a PDF of every scene in `corpus/` with the app's own engine, in a browser,
and compares it with what the canvas draws. What it checks and the limits it holds are in
[docs/TESTING.md](../../docs/TESTING.md), "PDF fidelity". The report it writes is `golden-report/`
in the repository's root: open `index.html`.

Everything here was made for this repository (CLAUDE.md: no third-party documents).

| File | What it is |
| --- | --- |
| `scenes.ts` | The corpus as code: each scene is a list of bare shapes with the properties under test. |
| `corpus/*.excalidraw` | The same scenes as plain Excalidraw files, laid out by Excalidraw itself and then fixed (ids, seeds), so hand-drawn strokes are the same on every run. Written by `npm run golden:corpus`; not edited by hand. |
| `images/valve.svg` | A small drawing of a valve symbol, written by hand for the `images` scene. |
| `images/photo.jpg` | A photograph-like picture of smooth colour, drawn on a canvas by `makeCorpus.ts` the first time it runs. |
| `images/pdf-page.png` | A Letter landscape page (a small cooling-water loop with a title block), made with jsPDF by `makeCorpus.ts` and drawn by the app's own pdf.js path, as the insert dialog would. |
| `golden.spec.ts` | One test per scene: pixels, the amount drawn per element, text, and which elements may be pictures. |
| `defects.spec.ts` | The suite checked against itself: fifteen single differences between a PDF and the canvas, each of which must fail the same checks. |
| `harness.ts`, `compare.ts`, `text.ts` | Making the PDF and the two pictures of each page, comparing them, and finding each line of text in the PDF. |
| `thresholds.ts` | The limits. Frozen: see DECISIONS D-031 before touching one. |
| `report.ts`, `reportIndex.ts` | The side-by-side report. |

The PNG in the `images` scene is the app's own icon, `public/icons/icon-192.png`.

## Scenes

| Scene | Covers |
| --- | --- |
| `annotations-clean` | The annotation tools as they draw: dimension lines, leaders with notes, a revision cloud and numbered balloons |
| `annotations-hand-drawn` | The same annotations restyled to the hand-drawn look and font |
| `arrows` | Arrows with every arrowhead, curved arrows, and arrows with a label |
| `elbow-arrows` | Elbow arrows in both styles |
| `fills-clean` | Every fill style in the clean style, and a filled closed line |
| `fills-hand-drawn` | Every fill style in the hand-drawn style |
| `frames-crossing` | A frame inside the sheet, things that cross the sheet's edge, and scratch beside it |
| `freedraw` | Freehand strokes of every width, with and without pen pressure |
| `images` | Pictures: PNG, JPEG and SVG, cropped, rotated, mirrored, half-clear and with rounded corners |
| `library-starter` | The nine starter library items placed on a sheet, as the library panel places them |
| `lines` | Lines: straight, bent and curved, in every stroke style and both styles |
| `pdf-reference-images` | Pages of a PDF inserted as reference pictures (the same file twice, at two sizes) on a Tabloid sheet, with mark-up beside them |
| `pdf-sheet-background` | A sheet made from a Letter landscape PDF page: the locked page behind, mark-up and a hatched box drawn on it, and the stamp |
| `opacity-rotation` | Rotated and half-clear shapes, text and lines lying over each other, and labelled arrows over a filled box |
| `other-scripts` | Greek, Cyrillic, Vietnamese, Chinese, Arabic, Hebrew, symbols and emoji, including text no bundled font can draw |
| `shapes-clean` | Rectangles, diamonds and ellipses in the clean style: sharp and rounded, three stroke widths, three stroke styles |
| `shapes-hand-drawn` | The same shapes in the two hand-drawn styles |
| `sheet-scale` | Three sheets of different paper at sheet scales 2.5, 1 and 1.6: three pages |
| `text-containers` | Text wrapped in rectangles, diamonds and ellipses in every alignment, and rotated text |
| `text-fonts` | Text in every bundled font, in each alignment, on several lines, with letter pairs that kern and join |
| `title-strip-minimal` | A small engineering sketch on a sheet with the "minimal" title strip |
| `title-strip-minimal-with-revisions` | The same sketch with the "minimal-with-revisions" strip |
| `title-strip-none` | The same sketch with no strip |

## Adding or changing a scene

1. Change `scenes.ts`.
2. `npm run golden:corpus` writes the `.excalidraw` files again.
3. `npm run golden`, and look at the report.

A scene is never taken out, and a limit is never widened, to make a failing case pass
(CLAUDE.md). If an element cannot be matched as vector shapes, its case goes to the raster
emitter in `src/pdf/fidelity.ts`, with the reason written there.
