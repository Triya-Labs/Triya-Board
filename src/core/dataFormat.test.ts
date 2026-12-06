import { describe, expect, it } from "vitest";
import type { ExportInput, ExportPlan } from "./dataFormat";
import {
  ExportTargetError,
  exportFileName,
  FORMAT_VERSION,
  FolderNames,
  formatJson,
  ImportError,
  planExport,
  readExport,
} from "./dataFormat";
import { safeFileName } from "./fileName";
import type { BoardRecord, FolderRecord, ProjectRecord, RevisionRecord } from "./model";
import { UNFILED_PROJECT_ID } from "./model";

const T = Date.UTC(2026, 11, 1, 8, 0, 0);

function project(id: string, name: string, extra: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    id,
    name,
    numberPrefix: "",
    revisionScheme: "letters",
    defaultStripVariant: "minimal",
    createdAt: T,
    updatedAt: T,
    trashedAt: null,
    ...extra,
  };
}

function folder(
  id: string,
  projectId: string,
  parentId: string | null,
  name: string,
): FolderRecord {
  return {
    id,
    projectId,
    parentId,
    name,
    sortKey: id,
    createdAt: T,
    updatedAt: T,
    trashedAt: null,
  };
}

function board(
  id: string,
  projectId: string,
  folderId: string | null,
  title: string,
  number: string | null = null,
): BoardRecord {
  return {
    id,
    projectId,
    folderId,
    title,
    number,
    stripVariant: null,
    searchText: "",
    draftHash: "",
    issuedHash: null,
    lastOpenedAt: T,
    createdAt: T,
    updatedAt: T,
    trashedAt: null,
  };
}

function revision(id: string, boardId: string, seq: number, label: string): RevisionRecord {
  return {
    id,
    boardId,
    seq,
    label,
    date: "2026-11-22",
    description: "",
    sceneBlob: "",
    pdfBlob: "",
    fileIds: [],
    pdfEngine: "vector-1",
    pdfFileName: "x.pdf",
    contentHash: "",
    issuedAt: T,
    trashedAt: null,
  };
}

function input(parts: {
  projects?: ProjectRecord[];
  folders?: FolderRecord[];
  boards?: BoardRecord[];
  revisions?: RevisionRecord[];
}): ExportInput {
  const revisions = new Map<string, RevisionRecord[]>();
  for (const entry of parts.revisions ?? []) {
    revisions.set(entry.boardId, [...(revisions.get(entry.boardId) ?? []), entry]);
  }
  return {
    projects: [project(UNFILED_PROJECT_ID, "Unfiled"), ...(parts.projects ?? [])],
    folders: parts.folders ?? [],
    boards: parts.boards ?? [],
    revisions,
  };
}

/** Every path a plan writes, folders with a trailing slash. */
function paths(plan: ExportPlan): string[] {
  const out: string[] = [];
  for (const entry of plan.projects) {
    out.push(`${entry.dir}/`, `${entry.dir}/project.json`);
    for (const dir of entry.folderDirs) out.push(`${dir}/`);
    for (const planned of entry.boards) {
      out.push(`${planned.dir}/`, planned.draftPath);
      for (const rev of planned.revisions) out.push(`${rev.dir}/`, rev.scenePath, rev.pdfPath);
    }
  }
  return out.sort();
}

describe("names in the open format (DATA-FORMAT 'Naming rules')", () => {
  it("replaces what Windows does not allow, slashes included, with a dash", () => {
    expect(safeFileName('Pump <A>: "B" / C \\ D | E? F*')).toBe("Pump -A-- -B- - C - D - E- F-");
  });

  it("removes leading and trailing dots and spaces", () => {
    expect(safeFileName(" ..Inlet manifold.. ")).toBe("Inlet manifold");
    expect(safeFileName("...")).toBe("Untitled");
  });

  it("gives reserved Windows names a trailing underscore, whatever follows the dot", () => {
    expect(safeFileName("CON")).toBe("CON_");
    expect(safeFileName("nul")).toBe("nul_");
    expect(safeFileName("COM1")).toBe("COM1_");
    expect(safeFileName("lpt9.txt")).toBe("lpt9.txt_");
    expect(safeFileName("CONSOLE")).toBe("CONSOLE");
  });

  it("keeps emoji whole, also where a long name is cut", () => {
    expect(safeFileName("Pump 🚰 station")).toBe("Pump 🚰 station");
    const cut = safeFileName(`${"a".repeat(119)}🚰`);
    expect(cut).toBe("a".repeat(119));
    expect(encodeURIComponent(cut)).toBeTruthy();
  });

  it("cuts a 200-character title to 120 characters", () => {
    const title = "Long ".repeat(40);
    expect(title.length).toBe(200);
    const name = safeFileName(title);
    expect(name.length).toBeLessThanOrEqual(120);
    expect(name.endsWith(" ")).toBe(false);
  });

  it("numbers names that collide, without regard to case, and stays within 120 characters", () => {
    const names = new FolderNames(["project.json"]);
    expect(names.claim("Piping")).toBe("Piping");
    expect(names.claim("piping")).toBe("piping (2)");
    expect(names.claim("PIPING")).toBe("PIPING (3)");
    expect(names.claim("Project.json")).toBe("Project.json (2)");
    const long = "x".repeat(200);
    expect(names.claim(long)).toBe("x".repeat(120));
    expect(names.claim(long)).toBe(`${"x".repeat(116)} (2)`);
  });

  it("names the zip after the scope and the day", () => {
    expect(exportFileName("all", "", T)).toBe("Triya Board backup 2026-12-01.zip");
    expect(exportFileName("project", "Pump Station", T)).toBe("Pump Station 2026-12-01.zip");
    expect(exportFileName("board", "SK-001 A/B", T)).toBe("SK-001 A-B 2026-12-01.zip");
  });
});

describe("planning an export (EXP-1, EXP-2)", () => {
  const records = input({
    projects: [project("p1", "Pump Station", { numberPrefix: "SK-" })],
    folders: [
      folder("f1", "p1", null, "Sketches"),
      folder("f2", "p1", "f1", "Piping"),
      folder("f3", "p1", null, "Civil"),
    ],
    boards: [
      board("b1", "p1", "f2", "Inlet manifold", "SK-001"),
      board("b2", "p1", "f1", "Layout", "SK-002"),
      board("b3", "p1", "f3", "Pad"),
      board("b4", UNFILED_PROJECT_ID, null, "Untitled sketch"),
    ],
    revisions: [revision("r2", "b1", 2, "B"), revision("r1", "b1", 1, "A")],
  });

  it("exports everything: real folders, a draft per board, revisions in order", () => {
    const plan = planExport(records, { kind: "all" });
    expect(plan.projects.map((entry) => entry.dir)).toEqual(["Unfiled", "Pump Station"]);
    expect(paths(plan)).toEqual(
      [
        "Unfiled/",
        "Unfiled/project.json",
        "Unfiled/Untitled sketch/",
        "Unfiled/Untitled sketch/Untitled sketch.excalidraw",
        "Pump Station/",
        "Pump Station/project.json",
        "Pump Station/Civil/",
        "Pump Station/Civil/Pad/",
        "Pump Station/Civil/Pad/Pad.excalidraw",
        "Pump Station/Sketches/",
        "Pump Station/Sketches/Piping/",
        "Pump Station/Sketches/SK-002 Layout/",
        "Pump Station/Sketches/SK-002 Layout/SK-002 Layout.excalidraw",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/SK-001 Inlet manifold.excalidraw",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev A/",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev A/SK-001 Rev A Inlet manifold.excalidraw",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev A/SK-001 Rev A Inlet manifold.pdf",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev B/",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev B/SK-001 Rev B Inlet manifold.excalidraw",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev B/SK-001 Rev B Inlet manifold.pdf",
      ].sort(),
    );
    const pump = plan.projects[1]?.manifest;
    expect(pump?.folders.map((entry) => entry.path)).toEqual([
      "Civil",
      "Sketches",
      "Sketches/Piping",
    ]);
    expect(pump?.boards.find((entry) => entry.id === "b1")?.revisions.map((r) => r.label)).toEqual([
      "A",
      "B",
    ]);
    expect(plan.projects[0]?.manifest.builtIn).toBe(true);
  });

  it("exports a project, a folder or a board with the folders above it and nothing else", () => {
    expect(paths(planExport(records, { kind: "project", projectId: "p1" }))).toHaveLength(17);
    expect(paths(planExport(records, { kind: "folder", folderId: "f2" }))).toEqual(
      [
        "Pump Station/",
        "Pump Station/project.json",
        "Pump Station/Sketches/",
        "Pump Station/Sketches/Piping/",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/SK-001 Inlet manifold.excalidraw",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev A/",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev A/SK-001 Rev A Inlet manifold.excalidraw",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev A/SK-001 Rev A Inlet manifold.pdf",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev B/",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev B/SK-001 Rev B Inlet manifold.excalidraw",
        "Pump Station/Sketches/Piping/SK-001 Inlet manifold/revisions/Rev B/SK-001 Rev B Inlet manifold.pdf",
      ].sort(),
    );
    const single = planExport(records, { kind: "board", boardId: "b3" });
    expect(single.scope).toBe("board");
    expect(paths(single)).toEqual(
      [
        "Pump Station/",
        "Pump Station/project.json",
        "Pump Station/Civil/",
        "Pump Station/Civil/Pad/",
        "Pump Station/Civil/Pad/Pad.excalidraw",
      ].sort(),
    );
    expect(single.projects[0]?.manifest.folders.map((entry) => entry.id)).toEqual(["f3"]);
  });

  it("keeps folders before boards of the same name, and boards apart from each other", () => {
    const plan = planExport(
      input({
        projects: [project("p1", "P")],
        folders: [folder("f1", "p1", null, "Pump")],
        boards: [board("b1", "p1", null, "Pump"), board("b2", "p1", null, "pump")],
      }),
      { kind: "project", projectId: "p1" },
    );
    expect(plan.projects[0]?.manifest.boards.map((entry) => entry.path)).toEqual([
      "Pump (2)",
      "pump (3)",
    ]);
    expect(plan.projects[0]?.boards.map((entry) => entry.draftPath)).toEqual([
      "P/Pump (2)/Pump (2).excalidraw",
      "P/pump (3)/pump (3).excalidraw",
    ]);
  });

  it("keeps project folders apart from the root's own files and from each other", () => {
    const plan = planExport(
      input({
        projects: [project("p1", "Unfiled"), project("p2", "_Trash"), project("p3", "triya.json")],
      }),
      { kind: "all" },
    );
    expect(plan.projects.map((entry) => entry.dir)).toEqual([
      "Unfiled",
      "_Trash (2)",
      "triya.json (2)",
      "Unfiled (2)",
    ]);
  });

  it("leaves out folders whose parent is not live, and their boards", () => {
    const plan = planExport(
      input({
        projects: [project("p1", "P")],
        folders: [folder("f2", "p1", "gone", "Orphan")],
        boards: [board("b1", "p1", "f2", "Lost"), board("b2", "p1", "gone", "Also lost")],
      }),
      { kind: "all" },
    );
    expect(plan.projects[1]?.boards).toEqual([]);
    expect(plan.projects[1]?.folderDirs).toEqual([]);
  });

  it("says so when what was asked for is gone", () => {
    expect(() => planExport(records, { kind: "board", boardId: "nope" })).toThrow(
      ExportTargetError,
    );
    expect(() => planExport(records, { kind: "folder", folderId: "nope" })).toThrow(
      ExportTargetError,
    );
    expect(() => planExport(records, { kind: "project", projectId: "nope" })).toThrow(
      ExportTargetError,
    );
  });
});

describe("reading an export back (EXP-3)", () => {
  const encode = (value: unknown) => new TextEncoder().encode(formatJson(value));
  const manifest = (extra: Record<string, unknown> = {}) => ({
    format: "triya-board",
    formatVersion: FORMAT_VERSION,
    appVersion: "1.0.0",
    writtenAt: "2026-12-05T09:40:00.000Z",
    scope: "all",
    ...extra,
  });
  const emptyProject = {
    id: "p",
    name: "P",
    builtIn: false,
    numberPrefix: "",
    revisionScheme: "letters",
    defaultStripVariant: "minimal",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
    folders: [],
    boards: [],
  };

  it("refuses a zip without triya.json as not an export", () => {
    expect(() => readExport(new Map([["a/readme.txt", new Uint8Array(1)]]))).toThrow(
      /not a Triya Board export/,
    );
  });

  it("refuses a newer major format version, and accepts its own", () => {
    const files = (version: number) =>
      new Map([
        ["Triya Board/triya.json", encode(manifest({ formatVersion: version }))],
        ["Triya Board/P/project.json", encode(emptyProject)],
      ]);
    expect(() => readExport(files(FORMAT_VERSION + 1))).toThrow(ImportError);
    expect(() => readExport(files(FORMAT_VERSION + 1))).toThrow(/newer version/);
    expect(readExport(files(FORMAT_VERSION)).projects.map((entry) => entry.name)).toEqual(["P"]);
  });

  it("refuses another program's JSON", () => {
    const files = new Map([["triya.json", encode({ format: "something-else", formatVersion: 1 })]]);
    expect(() => readExport(files)).toThrow(/not a Triya Board export/);
  });

  it("refuses an export whose files are missing, naming the file", () => {
    const files = new Map([
      ["Triya Board/triya.json", encode(manifest())],
      [
        "Triya Board/P/project.json",
        encode({
          ...emptyProject,
          boards: [
            {
              id: "b",
              folderId: null,
              title: "B",
              number: null,
              stripVariant: null,
              path: "B",
              draft: "B.excalidraw",
              createdAt: "2026-12-01T08:00:00.000Z",
              updatedAt: "2026-12-01T08:00:00.000Z",
              revisions: [],
            },
          ],
        }),
      ],
    ]);
    expect(() => readExport(files)).toThrow(/incomplete or damaged.*B\.excalidraw/);
  });

  it("refuses folders that form a loop or hang from nothing", () => {
    const files = new Map([
      ["Triya Board/triya.json", encode(manifest())],
      [
        "Triya Board/P/project.json",
        encode({
          ...emptyProject,
          folders: [
            {
              id: "a",
              parentId: "b",
              name: "A",
              path: "A",
              createdAt: emptyProject.createdAt,
              updatedAt: emptyProject.createdAt,
            },
            {
              id: "b",
              parentId: "a",
              name: "B",
              path: "B",
              createdAt: emptyProject.createdAt,
              updatedAt: emptyProject.createdAt,
            },
          ],
        }),
      ],
    ]);
    expect(() => readExport(files)).toThrow(/parent is missing/);
  });

  it("ignores a mirror's bookkeeping, its _Trash and macOS's extra folder", () => {
    const files = new Map([
      ["Triya Board/triya.json", encode(manifest())],
      ["Triya Board/.triya-mirror.json", encode({})],
      ["Triya Board/_Trash/project.json", encode({})],
      ["__MACOSX/Triya Board/triya.json", new Uint8Array(3)],
      ["Triya Board/P/project.json", encode(emptyProject)],
    ]);
    expect(readExport(files).projects).toHaveLength(1);
  });
});
