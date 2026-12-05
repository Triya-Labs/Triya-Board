# Test fixtures

Everything here was made for this repository (CLAUDE.md: no third-party documents).

| File | What it is | Made by |
| --- | --- | --- |
| `pump-room.excalidraw` | A plain Excalidraw file: a rectangle, an ellipse, an arrow between them, a line of text and one embedded picture (the app's own touch icon). Its saved view is scrolled far away and zoomed, to show that a board opened from a file is centred on its content. | Drawn in Triya Board's canvas and saved in the format Excalidraw writes. |
| `clipboard-shapes.json` | What Excalidraw puts on the clipboard when shapes are copied: `{"type": "excalidraw/clipboard", "elements": […]}`. The same four shapes as above, without the picture. | Taken from the same drawing. |

Not a file, but made the same way: `tests/e2e/sheetBoard.ts` writes a drawing with three sheets
and any number of plain shapes in code, for the start-up check with a drawing on the board.
