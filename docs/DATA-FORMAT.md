# Open data format

Status: **version 1, final** (Phase 8). The zip export writes it and the import reads it; the
folder mirror of Phase 9 writes the same layout. The example below is checked against the real
writer by `src/format/dataFormatDoc.test.ts`: the tree and every JSON file in it must match this
document exactly.

This is the layout of a Triya Board zip export and of a mirror folder (EXP-1). It is meant to be
readable without Triya Board: real folders, standard Excalidraw files, ordinary PDFs, and plain
JSON for the rest.

## Layout

A full export (`scope: "all"`) of a device with one board in Unfiled and one project:

<!-- example-tree -->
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

Everything sits in one folder, `Triya Board/`. The zip also has an entry for every folder, so an
empty folder of the app is an empty folder in the zip.

A partial export (one project, folder or board) has the same shape with only that subtree: the
project folder with its `project.json`, the folders above the exported folder or board (and only
those), and what is inside. `library.excalidrawlib` is only in full exports. `triya.json` says
what the scope was.

Nothing in the Trash is exported: not deleted projects, folders or boards, and not withdrawn
revisions.

A mirror folder may also contain `.triya-mirror.json` (the mirror job's bookkeeping) and `_Trash/`
(mirror copies of boards that are in the app's Trash). Importers ignore both, and an export never
gives a project either name.

`_Trash/` keeps the paths the files had: a deleted board is at
`_Trash/<Project>/<Folder>/<Board>/…`, a withdrawn revision at
`_Trash/<Project>/…/<Board>/revisions/Rev <label>/…`. When that place is taken by an earlier
deletion, the board's folder gets ` (2)`, ` (3)`, … Files leave `_Trash/` when the app's Trash is
emptied or the item expires. `.triya-mirror.json` lists every file the mirror wrote, with its
SHA-256; it is for the app, and its layout may change without a new `formatVersion`.

## Files

All JSON is UTF-8, indented with two spaces, with a final newline. Times are ISO 8601 in UTC.

### `triya.json`

<!-- file: Triya Board/triya.json -->
```json
{
  "format": "triya-board",
  "formatVersion": 1,
  "appVersion": "1.0.0",
  "writtenAt": "2026-12-05T09:40:00.000Z",
  "scope": "all"
}
```

| Field | Meaning |
| --- | --- |
| `format` | Always `triya-board`. A zip without it is not an export. |
| `formatVersion` | See [Versioning](#versioning). |
| `appVersion` | The version of the app that wrote it. For people; readers do not use it. |
| `writtenAt` | When the export began to be read. |
| `scope` | `all`, `project`, `folder` or `board`. Only `all` counts as a backup (STO-3). |

### `project.json`

One per project folder, including `Unfiled/`. It is the authoritative metadata. Folder and file
names are for people; readers use the ids and paths recorded here and never parse names.

<!-- file: Triya Board/Unfiled/project.json -->
```json
{
  "id": "unfiled",
  "name": "Unfiled",
  "builtIn": true,
  "numberPrefix": "",
  "revisionScheme": "letters",
  "defaultStripVariant": "minimal",
  "createdAt": "2026-11-02T09:00:00.000Z",
  "updatedAt": "2026-11-02T09:00:00.000Z",
  "folders": [],
  "boards": [
    {
      "id": "c3d4e5f6-0718-4293-a4b5-c6d7e8f90a13",
      "folderId": null,
      "title": "Untitled sketch",
      "number": null,
      "stripVariant": null,
      "path": "Untitled sketch",
      "draft": "Untitled sketch.excalidraw",
      "createdAt": "2026-11-20T08:10:00.000Z",
      "updatedAt": "2026-12-01T16:30:00.000Z",
      "revisions": []
    }
  ]
}
```

<!-- file: Triya Board/Pump Station/project.json -->
```json
{
  "id": "5d0c1f9e-8a51-4d1e-9a8e-1f0e3f6f2b11",
  "name": "Pump Station",
  "builtIn": false,
  "numberPrefix": "SK-",
  "revisionScheme": "letters",
  "defaultStripVariant": "minimal",
  "createdAt": "2026-11-20T08:00:00.000Z",
  "updatedAt": "2026-11-20T08:00:00.000Z",
  "folders": [
    {
      "id": "0b7e4a52-3c55-4f0e-8d0a-9c1b2e3d4f51",
      "parentId": null,
      "name": "Sketches",
      "path": "Sketches",
      "createdAt": "2026-11-20T08:05:00.000Z",
      "updatedAt": "2026-11-20T08:05:00.000Z"
    },
    {
      "id": "7a1f2b3c-4d5e-4f60-8a9b-0c1d2e3f4a52",
      "parentId": "0b7e4a52-3c55-4f0e-8d0a-9c1b2e3d4f51",
      "name": "Piping",
      "path": "Sketches/Piping",
      "createdAt": "2026-11-20T08:05:00.000Z",
      "updatedAt": "2026-11-20T08:05:00.000Z"
    }
  ],
  "boards": [
    {
      "id": "9e8d7c6b-5a49-4382-b716-05f4e3d2c1b0",
      "folderId": "7a1f2b3c-4d5e-4f60-8a9b-0c1d2e3f4a52",
      "title": "Inlet manifold",
      "number": "SK-001",
      "stripVariant": "minimal-with-revisions",
      "path": "Sketches/Piping/SK-001 Inlet manifold",
      "draft": "SK-001 Inlet manifold.excalidraw",
      "createdAt": "2026-11-20T08:10:00.000Z",
      "updatedAt": "2026-12-01T16:30:00.000Z",
      "revisions": [
        {
          "id": "1f2e3d4c-5b6a-4798-8a7b-6c5d4e3f2a10",
          "seq": 1,
          "label": "A",
          "date": "2026-11-22",
          "description": "Issued for comment",
          "issuedAt": "2026-11-22T15:00:00.000Z",
          "scene": "revisions/Rev A/SK-001 Rev A Inlet manifold.excalidraw",
          "pdf": "revisions/Rev A/SK-001 Rev A Inlet manifold.pdf",
          "pdfEngine": "vector-1",
          "pdfFileName": "SK-001 Rev A Inlet manifold.pdf"
        },
        {
          "id": "2a3b4c5d-6e7f-4809-9a1b-2c3d4e5f6a21",
          "seq": 2,
          "label": "B",
          "date": "2026-12-01",
          "description": "Valve V-2 added",
          "issuedAt": "2026-12-01T15:00:00.000Z",
          "scene": "revisions/Rev B/SK-001 Rev B Inlet manifold.excalidraw",
          "pdf": "revisions/Rev B/SK-001 Rev B Inlet manifold.pdf",
          "pdfEngine": "vector-1",
          "pdfFileName": "SK-001 Rev B Inlet manifold.pdf"
        }
      ]
    }
  ]
}
```

Project fields:

| Field | Meaning |
| --- | --- |
| `id` | The project's id on the device that wrote it. `unfiled` for the built-in project. |
| `name` | The project's name. |
| `builtIn` | `true` only for Unfiled (ORG-4). |
| `numberPrefix` | Prefix for document numbers, such as `SK-`; empty for none (DOC-2). |
| `revisionScheme` | `letters` (A, B, C), `numbers` (0, 1, 2), `p-numbers` (P1, P2) or `custom` (REV-3). |
| `customRevisionLabels` | The labels of the `custom` scheme, in order. Only present with that scheme. |
| `defaultStripVariant` | The title strip of boards that have not chosen their own: `none`, `minimal` or `minimal-with-revisions` (TTL-1). |
| `createdAt`, `updatedAt` | When the project was made and last changed. |
| `folders` | Every exported folder, parents before their children. |
| `boards` | Every exported board. |

Folder fields: `id`; `parentId` (the folder it sits in, `null` at the root of the project);
`name`; `path` (where it was written, relative to the project folder); `createdAt`, `updatedAt`.

Board fields:

| Field | Meaning |
| --- | --- |
| `id` | The board's id on the device that wrote it. |
| `folderId` | The folder it sits in, `null` at the root of the project. |
| `title`, `number` | The board's identity (DOC-1). `number` is `null` when it has none. |
| `stripVariant` | The board's own title strip, or `null` to follow the project's default. |
| `path` | The board's folder, relative to the project folder. |
| `draft` | The draft's `.excalidraw` file, relative to the board's folder. |
| `createdAt`, `updatedAt` | When the board was made and last changed. |
| `revisions` | Its issued revisions, oldest first. |

Revision fields:

| Field | Meaning |
| --- | --- |
| `id` | The revision's id on the device that wrote it. |
| `seq` | Its place in the board's sequence, from 1 (REV-6). |
| `label`, `date`, `description` | As issued (REV-3, REV-4); `date` is `YYYY-MM-DD`. Only the description can have been corrected since (REV-5). |
| `issuedAt` | When the revision was stored. |
| `scene` | The frozen board, relative to the board's folder. |
| `pdf` | The PDF stored at issue, relative to the board's folder. |
| `pdfEngine` | Which engine made the PDF: `raster-1` (Phase 5) or `vector-1` (Phase 6 on). |
| `pdfFileName` | The name the PDF was handed out under at issue (OUT-3). |

### `.excalidraw` files

Standard Excalidraw JSON (`"type": "excalidraw"`, `"version": 2`), complete with a `files` map
holding every image the drawing uses as a data URL (`mimeType`, `id`, `dataURL`, `created`), so
each file opens on its own in plain Excalidraw (EXP-4). The draft's file is the board as it is
now; a revision's is the whole frozen board, scratch space included, as it was issued. `appState`
holds only the saved part of the view and the drawing style.

Triya Board features are ordinary elements carrying `customData.triya` (ARCHITECTURE §6.1):
sheets are frames, title strips and stamps are locked, grouped shapes and text, annotations are
arrows, lines, ellipses and text. Excalidraw preserves `customData` when it saves a file again.

An image used in several revisions is written into each file; in the browser it is stored once.

### `.pdf` files

The PDF stored when the revision was issued, byte for byte. It is never made again.

### `library.excalidrawlib`

The personal library (STO-4) as a standard Excalidraw library file (`"type": "excalidrawlib"`,
`"version": 2`), the same file "Export…" in the library panel writes. Present in full exports and
in the mirror; empty `libraryItems` when the library is. The starter items that come with the app
are never in it.

- Each item has its `id`, `status` (`"unpublished"`), `created` (milliseconds since 1970),
  `name` and `elements` (standard Excalidraw elements, as stored).
- When items show pictures, the file has a `files` map like an `.excalidraw` file's, with the
  pictures as data URLs. Excalidraw's own library format has no such field and ignores it; Triya
  Board reads it back. Without pictures the field is left out.
- A full import merges the file into the personal library by item id: items the device has (in
  the Trash too) are skipped. Files made by Excalidraw itself, version 2 or 1, are read the same
  way; a version 1 item, which has no id, gets one made from its content.

For the example tree above, with one item in the library:

<!-- library-file -->
```json
{
  "type": "excalidrawlib",
  "version": 2,
  "source": "https://triya-board.openengtools.com",
  "libraryItems": [
    {
      "id": "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a",
      "status": "unpublished",
      "created": 1795860000000,
      "name": "Gate valve",
      "elements": [
        {
          "id": "valve-body",
          "type": "diamond",
          "x": 0,
          "y": 0,
          "width": 40,
          "height": 40,
          "strokeColor": "#1e1e1e",
          "roughness": 0
        }
      ]
    }
  ]
}
```

## Naming rules

- Board folder and draft file: `<number> <title>`, or `<title>` when there is no number.
- Revision folder: `Rev <label>`. Revision files: `<number> Rev <label> <title>`, with
  `.excalidraw` and `.pdf`.
- Project folders: the project's name. Folders: the folder's name.
- Characters not allowed on Windows (`< > : " / \ | ? *` and control characters) are replaced with
  `-`. Runs of white space become one space. Leading and trailing dots and spaces are removed.
  Reserved names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`…`COM9`, `LPT1`…`LPT9`, whatever follows a
  dot) get a trailing `_`. A name that is empty after this is `Untitled`.
- Names are at most 120 characters, extension included, and are never cut in the middle of a
  character (an emoji stays whole).
- Names that collide in one folder, compared without regard to case, get ` (2)`, ` (3)`, … in the
  order folders first, then boards, each by name. At the root, `triya.json`,
  `library.excalidrawlib`, `.triya-mirror.json` and `_Trash` are taken; in a project folder,
  `project.json` is.

## Versioning

`formatVersion` is a single integer. A reader accepts its own version and older ones, and refuses
newer ones with a message that asks for an update. Adding optional fields does not change the
version; a reader ignores fields it does not know.

## Zip

A standard zip. `.pdf` files are stored as they are (they are compressed already); everything
else is deflated. File names are UTF-8. The app streams the zip as it writes it, one board at a
time, so a large export does not have to fit in memory.

## Import

Import always creates copies with new ids and never merges (EXP-3). Ids in the files are used
only to connect records within one import.

- Before anything is written, the whole zip is read and checked: `triya.json`, every
  `project.json`, and every file they name. A zip that is not an export, is damaged or partial, or
  has a newer `formatVersion` is refused with a message, and nothing is imported.
- Each project becomes a new project. When a project of the same name exists, the copy is named
  ` (2)`, ` (3)`, … The content of the export's Unfiled goes into Unfiled; its top folders get a
  number in the same way when Unfiled has folders of the same name.
- Titles, numbers, title strips, folders, revisions (labels, dates, descriptions, sequence, issue
  times) and dates of creation and change come through as they were. PDFs are stored byte for
  byte. Each board's "changes since Rev X" state is worked out again from its draft and latest
  revision.
- Everything is written in one transaction: an import that fails part of the way leaves nothing
  behind.
