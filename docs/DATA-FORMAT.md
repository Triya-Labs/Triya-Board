# Open data format

Status: **draft, version 1**. Phase 8 builds the writer and reader and finalises this document.
Until then it is the design to build to.

This is the layout of a Triya Board zip export and of a mirror folder (EXP-1). It is meant to be
readable without Triya Board: real folders, standard Excalidraw files, ordinary PDFs, and plain
JSON for the rest.

## Layout

```
Triya Board/
├─ triya.json
├─ library.excalidrawlib
├─ Unfiled/
│  ├─ project.json
│  └─ Untitled sketch/
│     └─ Untitled sketch.excalidraw
└─ Pump Station/
   ├─ project.json
   └─ Sketches/
      └─ Piping/
         └─ SK-001 Inlet manifold/
            ├─ SK-001 Inlet manifold.excalidraw
            └─ revisions/
               ├─ Rev A/
               │  ├─ SK-001 Rev A Inlet manifold.excalidraw
               │  └─ SK-001 Rev A Inlet manifold.pdf
               └─ Rev B/
                  ├─ SK-001 Rev B Inlet manifold.excalidraw
                  └─ SK-001 Rev B Inlet manifold.pdf
```

A partial export (one project, folder or board) has the same shape with only that subtree, and
`triya.json` says what the scope was.

A mirror folder may also contain `.triya-mirror.json` (the mirror job's bookkeeping) and `_Trash/`
(mirror copies of boards that are in the app's Trash). Importers ignore both.

## Files

### `triya.json`

```json
{
  "format": "triya-board",
  "formatVersion": 1,
  "appVersion": "1.0.0",
  "writtenAt": "2026-12-05T09:40:00Z",
  "scope": "all"
}
```

`scope` is `all`, `project`, `folder` or `board`. Only `all` counts as a backup.

### `project.json`

One per project folder, including `Unfiled/`. It is the authoritative metadata. Folder and file
names are for people; readers use the paths recorded here and never parse names.

```json
{
  "id": "p_01H…",
  "name": "Pump Station",
  "builtIn": false,
  "numberPrefix": "SK-",
  "revisionScheme": { "type": "alpha" },
  "titleStrip": "minimal",
  "folders": [
    { "id": "f_01…", "parentId": null, "name": "Sketches", "path": "Sketches" },
    { "id": "f_02…", "parentId": "f_01…", "name": "Piping", "path": "Sketches/Piping" }
  ],
  "boards": [
    {
      "id": "b_01…",
      "folderId": "f_02…",
      "title": "Inlet manifold",
      "number": "SK-001",
      "titleStrip": "minimal+revisions",
      "path": "Sketches/Piping/SK-001 Inlet manifold",
      "draft": "SK-001 Inlet manifold.excalidraw",
      "createdAt": "2026-11-20T08:00:00Z",
      "updatedAt": "2026-12-01T16:30:00Z",
      "revisions": [
        {
          "id": "r_01…",
          "label": "A",
          "date": "2026-11-22",
          "description": "Issued for comment",
          "scene": "revisions/Rev A/SK-001 Rev A Inlet manifold.excalidraw",
          "pdf": "revisions/Rev A/SK-001 Rev A Inlet manifold.pdf",
          "pdfEngine": "vector-1"
        }
      ]
    }
  ]
}
```

`revisionScheme.type` is `alpha` (A-B-C), `numeric` (0-1-2), `p` (P1-P2) or `custom` with a
`labels` array.

### `.excalidraw` files

Standard Excalidraw JSON (`"type": "excalidraw"`), complete with a `files` map holding images as
data URLs, so each file opens on its own in Excalidraw.

Triya Board features are ordinary elements carrying `customData.triya` (see ARCHITECTURE §6.1):
sheets are frames, title strips and stamps are locked or grouped shapes and text, annotations are
arrows, lines, ellipses and text. Excalidraw preserves `customData` when it re-saves a file.

A revision's `.excalidraw` is the whole frozen board, scratch space included.

### `.pdf` files

The PDF stored when the revision was issued, byte for byte.

### `library.excalidrawlib`

The personal library as a standard Excalidraw library file. Present in full exports and mirrors.

## Naming rules

- Board folder and file: `<number> <title>`, or `<title>` when there is no number.
- Revision files: `<number> Rev <label> <title>`.
- Characters not allowed on Windows (`< > : " / \ | ? *` and control characters) are replaced with
  `-`. Leading and trailing dots and spaces are removed. Reserved names (`CON`, `PRN`, `AUX`, `NUL`,
  `COM1`…, `LPT1`…) get a trailing `_`. Names are cut to 120 characters.
- Names that collide in one folder, compared case-insensitively, get ` (2)`, ` (3)`, …

## Versioning

`formatVersion` is a single integer. A reader accepts its own version and older ones, and refuses
newer ones with a message. Adding optional fields does not change the version.

## Import

Import always creates copies with new ids and never merges (EXP-3). Ids in the files are used only
to connect records within one import.
