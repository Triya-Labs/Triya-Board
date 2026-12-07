# Test fixtures

Everything here was made for this repository (CLAUDE.md: no third-party documents).

| File | What it is | Made by |
| --- | --- | --- |
| `pump-room.excalidraw` | A plain Excalidraw file: a rectangle, an ellipse, an arrow between them, a line of text and one embedded picture (the app's own touch icon). Its saved view is scrolled far away and zoomed, to show that a board opened from a file is centred on its content. | Drawn in Triya Board's canvas and saved in the format Excalidraw writes. |
| `excalidraw-made.excalidrawlib` | A library file in the form excalidraw.com writes (`"source": "https://excalidraw.com"`, items `"unpublished"`): "Tank and pump" (the rectangle and ellipse of `pump-room.excalidraw`) and an item with no name holding its line of text. | Taken from the same drawing, saved as a library. |
| `phase-2-database/phase-2-database.json` | Browser storage as the Phase 2 build (commit 7c76585) left it after a person used it: every IndexedDB database with its stores, indexes and records (binary data as base64), and `localStorage`. A first board with a rectangle, text and a pasted picture; projects "Harbour works" (prefix HW-, numbered revisions, nested folders, boards HW-001 and HW-010) and "Pump house" (folded, PH-001, and PH-002 in the Trash). Read by `tests/e2e/sto-7-upgrade.spec.ts` (STO-7). | Captured by `phase-2-database/capture.spec.ts`, run in a checkout of that commit against its own build; the steps are at the top of that file. |
| `clipboard-shapes.json` | What Excalidraw puts on the clipboard when shapes are copied: `{"type": "excalidraw/clipboard", "elements": […]}`. The same four shapes as above, without the picture. | Taken from the same drawing. |

Not a file, but made the same way: `tests/e2e/sheetBoard.ts` writes a drawing with three sheets
and any number of plain shapes in code, for the start-up check with a drawing on the board.
