import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BoardRecord, FolderRecord, ProjectRecord, RevisionRecord } from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import type { ExportSource } from "./exportTree";
import { writeExport } from "./exportTree";
import { createMemoryWriter } from "./writer";

/**
 * DATA-FORMAT.md is the format's specification (EXP-1). Its example is this fixture, written by
 * the real writer: the tree, and every JSON file, must match the document exactly. A change to
 * the writer that the document does not follow fails here.
 */

const at = (iso: string) => Date.parse(iso);

const unfiled: ProjectRecord = {
  id: UNFILED_PROJECT_ID,
  name: "Unfiled",
  numberPrefix: "",
  revisionScheme: "letters",
  defaultStripVariant: "minimal",
  createdAt: at("2026-11-02T09:00:00Z"),
  updatedAt: at("2026-11-02T09:00:00Z"),
  trashedAt: null,
};
const pump: ProjectRecord = {
  id: "5d0c1f9e-8a51-4d1e-9a8e-1f0e3f6f2b11",
  name: "Pump Station",
  numberPrefix: "SK-",
  revisionScheme: "letters",
  defaultStripVariant: "minimal",
  createdAt: at("2026-11-20T08:00:00Z"),
  updatedAt: at("2026-11-20T08:00:00Z"),
  trashedAt: null,
};
const folder = (id: string, parentId: string | null, name: string): FolderRecord => ({
  id,
  projectId: pump.id,
  parentId,
  name,
  sortKey: id,
  createdAt: at("2026-11-20T08:05:00Z"),
  updatedAt: at("2026-11-20T08:05:00Z"),
  trashedAt: null,
});
const sketches = folder("0b7e4a52-3c55-4f0e-8d0a-9c1b2e3d4f51", null, "Sketches");
const piping = folder("7a1f2b3c-4d5e-4f60-8a9b-0c1d2e3f4a52", sketches.id, "Piping");
const board = (
  id: string,
  projectId: string,
  folderId: string | null,
  title: string,
  number: string | null,
  stripVariant: BoardRecord["stripVariant"],
): BoardRecord => ({
  id,
  projectId,
  folderId,
  title,
  number,
  stripVariant,
  searchText: "",
  draftHash: "",
  issuedHash: null,
  lastOpenedAt: 0,
  createdAt: at("2026-11-20T08:10:00Z"),
  updatedAt: at("2026-12-01T16:30:00Z"),
  trashedAt: null,
});
const sketch = board(
  "c3d4e5f6-0718-4293-a4b5-c6d7e8f90a13",
  UNFILED_PROJECT_ID,
  null,
  "Untitled sketch",
  null,
  null,
);
const inlet = board(
  "9e8d7c6b-5a49-4382-b716-05f4e3d2c1b0",
  pump.id,
  piping.id,
  "Inlet manifold",
  "SK-001",
  "minimal-with-revisions",
);
const revision = (id: string, seq: number, label: string, date: string, description: string) =>
  ({
    id,
    boardId: inlet.id,
    seq,
    label,
    date,
    description,
    sceneBlob: "",
    pdfBlob: "",
    fileIds: [],
    pdfEngine: "vector-1",
    pdfFileName: `SK-001 Rev ${label} Inlet manifold.pdf`,
    contentHash: "",
    issuedAt: at(`${date}T15:00:00Z`),
    trashedAt: null,
  }) satisfies RevisionRecord;

const source: ExportSource = {
  async records() {
    return {
      projects: [unfiled, pump],
      folders: [sketches, piping],
      boards: [sketch, inlet],
      revisions: new Map([
        [
          inlet.id,
          [
            revision(
              "1f2e3d4c-5b6a-4798-8a7b-6c5d4e3f2a10",
              1,
              "A",
              "2026-11-22",
              "Issued for comment",
            ),
            revision(
              "2a3b4c5d-6e7f-4809-9a1b-2c3d4e5f6a21",
              2,
              "B",
              "2026-12-01",
              "Valve V-2 added",
            ),
          ],
        ],
      ]),
      library: [
        {
          id: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a",
          name: "Gate valve",
          elements: [
            {
              id: "valve-body",
              type: "diamond",
              x: 0,
              y: 0,
              width: 40,
              height: 40,
              strokeColor: "#1e1e1e",
              roughness: 0,
            },
          ],
          fileIds: [],
          createdAt: at("2026-11-28T10:00:00Z"),
          updatedAt: at("2026-11-28T10:00:00Z"),
          trashedAt: null,
        },
      ],
    };
  },
  async draft() {
    return { elements: [], appState: {}, fileIds: [] };
  },
  async revisionScene() {
    return { elements: [], appState: {}, fileIds: [] };
  },
  async revisionPdf() {
    return new TextEncoder().encode("%PDF-1.7");
  },
  async files() {
    return [];
  },
};

const doc = readFileSync(new URL("../../docs/DATA-FORMAT.md", import.meta.url), "utf8");

/** The example tree, as the paths it draws: folders end in `/`. */
function treeInDoc(): string[] {
  const block = /<!-- example-tree -->\s*```\n([\s\S]*?)```/.exec(doc)?.[1];
  if (!block) throw new Error("DATA-FORMAT.md has no example tree");
  const paths: string[] = [];
  const stack: string[] = [];
  for (const line of block.split("\n").filter((entry) => entry.trim() !== "")) {
    const match = /^((?:│ {2}| {3})*)(?:├─ |└─ )?(.+)$/.exec(line);
    if (!match) throw new Error(`Cannot read tree line: ${line}`);
    const depth = (match[1]?.length ?? 0) / 3 + (line.includes("─ ") ? 1 : 0);
    const name = match[2] ?? "";
    stack.length = depth;
    const path = [...stack, name.replace(/\/$/, "")].join("/");
    paths.push(name.endsWith("/") ? `${path}/` : path);
    if (name.endsWith("/")) stack.push(name.replace(/\/$/, ""));
  }
  return paths.sort();
}

/** The JSON files the document shows, by path. */
function jsonInDoc(): Map<string, unknown> {
  const files = new Map<string, unknown>();
  for (const match of doc.matchAll(/<!-- file: (.+?) -->\s*```json\n([\s\S]*?)```/g)) {
    files.set(match[1] ?? "", JSON.parse(match[2] ?? ""));
  }
  return files;
}

/** The library file the document shows. */
function libraryInDoc(): unknown {
  const block = /<!-- library-file -->\s*```json\n([\s\S]*?)```/.exec(doc)?.[1];
  if (!block) throw new Error("DATA-FORMAT.md has no example library file");
  return JSON.parse(block);
}

describe("DATA-FORMAT.md matches what the writer writes (EXP-1)", () => {
  it("in the tree and in every JSON file", async () => {
    const { writer, files, dirs } = createMemoryWriter();
    await writeExport(source, { kind: "all" }, writer, {
      appVersion: "1.0.0",
      now: () => at("2026-12-05T09:40:00Z"),
    });
    const written = [...dirs.map((dir) => `${dir}/`), ...files.keys()].sort();
    expect(written).toEqual(treeInDoc());

    const shown = jsonInDoc();
    const jsonFiles = [...files.keys()].filter((path) => path.endsWith(".json"));
    expect([...shown.keys()].sort()).toEqual(jsonFiles.sort());
    for (const path of jsonFiles) {
      const text = new TextDecoder().decode(files.get(path));
      expect(JSON.parse(text), path).toEqual(shown.get(path));
    }
    // The library file too (STO-4).
    const library = "Triya Board/library.excalidrawlib";
    const libraryText = new TextDecoder().decode(files.get(library));
    expect(JSON.parse(libraryText)).toEqual(libraryInDoc());
  });
});
