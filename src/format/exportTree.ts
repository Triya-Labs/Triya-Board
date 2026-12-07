import type { ExportInput, ExportPlan, ExportScope } from "@/core/dataFormat";
import {
  formatJson,
  LIBRARY_FILE,
  MANIFEST_FILE,
  PROJECT_FILE,
  planExport,
  REVISIONS_DIR,
  ROOT_DIR,
  triyaManifest,
} from "@/core/dataFormat";
import { bytesToDataUrl } from "@/core/dataUrl";
import type { FileToEmbed } from "@/core/drawingFile";
import {
  EXCALIDRAW_FILE_SOURCE,
  parseExcalidrawFile,
  serialiseExcalidrawFile,
} from "@/core/drawingFile";
import { serialiseLibraryFile } from "@/core/library";
import type { LibraryItemRecord, PersistedAppState, StoredElement } from "@/core/model";
import type { Storage } from "@/storage";
import type { TreeWriter } from "./writer";

/**
 * Export (EXP-1, EXP-2, ARCHITECTURE §10.2): walks the tree of one scope and writes it in the
 * open format through a `TreeWriter`. One board is read at a time, so what is in memory is
 * bounded by the largest board, not by everything.
 */

/** A drawing as it is stored: elements, the saved app state, and the ids of its images. */
export interface SourceScene {
  readonly elements: readonly StoredElement[];
  readonly appState: PersistedAppState;
  readonly fileIds: readonly string[];
}

export interface SourceFile {
  readonly id: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
  readonly createdAt: number;
}

/** Where an export reads from. The app's storage is one; tests make their own. */
export interface ExportSource {
  /** Everything that is not in the Trash. */
  records(): Promise<ExportInput>;
  draft(boardId: string): Promise<SourceScene>;
  revisionScene(revisionId: string): Promise<SourceScene>;
  /** Byte for byte as stored at issue. */
  revisionPdf(revisionId: string): Promise<Uint8Array>;
  /** The images under these ids. Unknown ids are left out. */
  files(ids: readonly string[]): Promise<SourceFile[]>;
}

export interface ExportOptions {
  readonly appVersion: string;
  readonly now?: () => number;
  /** Called after each board, with how many are written and how many there are. */
  readonly onProgress?: (done: number, total: number) => void;
}

export interface ExportOutcome {
  /** When reading began. A full export is a backup of everything up to this moment (STO-3). */
  readonly startedAt: number;
  readonly plan: ExportPlan;
  readonly boards: number;
  readonly revisions: number;
}

/** Lets the page breathe between boards: a large export must not freeze the screen. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A drawing as a standard `.excalidraw` file, its pictures embedded (EXP-4). */
export async function drawingText(source: ExportSource, scene: SourceScene): Promise<string> {
  const files: FileToEmbed[] = (await source.files(scene.fileIds)).map((file) => ({
    id: file.id,
    mimeType: file.mimeType,
    dataURL: bytesToDataUrl(file.bytes, file.mimeType),
    created: file.createdAt,
  }));
  return serialiseExcalidrawFile(scene, files);
}

/**
 * The personal library as a standard `.excalidrawlib` file (STO-4), the pictures its items show
 * embedded (DATA-FORMAT.md).
 */
export async function libraryText(
  source: ExportSource,
  items: readonly LibraryItemRecord[],
): Promise<string> {
  const fileIds = [...new Set(items.flatMap((item) => item.fileIds))];
  const files: FileToEmbed[] = (await source.files(fileIds)).map((file) => ({
    id: file.id,
    mimeType: file.mimeType,
    dataURL: bytesToDataUrl(file.bytes, file.mimeType),
    created: file.createdAt,
  }));
  return serialiseLibraryFile(
    items.map((item) => ({
      id: item.id,
      name: item.name,
      elements: item.elements,
      created: item.createdAt,
    })),
    EXCALIDRAW_FILE_SOURCE,
    files,
  );
}

/**
 * Writes one scope of the tree and closes the writer. Throws `ExportTargetError` when what was
 * asked for is gone; the writer is then left unclosed for the caller to abandon.
 */
export async function writeExport(
  source: ExportSource,
  scope: ExportScope,
  writer: TreeWriter,
  options: ExportOptions,
): Promise<ExportOutcome> {
  const now = options.now ?? Date.now;
  const startedAt = now();
  const input = await source.records();
  const plan = planExport(input, scope);
  const total = plan.projects.reduce((sum, project) => sum + project.boards.length, 0);
  let done = 0;
  let revisions = 0;

  await writer.mkdir(ROOT_DIR);
  await writer.writeFile(
    `${ROOT_DIR}/${MANIFEST_FILE}`,
    formatJson(triyaManifest(plan.scope, options.appVersion, startedAt)),
  );
  if (plan.scope === "all") {
    // The personal library travels with every backup (STO-4).
    await writer.writeFile(
      `${ROOT_DIR}/${LIBRARY_FILE}`,
      await libraryText(source, input.library ?? []),
    );
  }
  options.onProgress?.(0, total);

  for (const project of plan.projects) {
    await writer.mkdir(`${ROOT_DIR}/${project.dir}`);
    await writer.writeFile(
      `${ROOT_DIR}/${project.dir}/${PROJECT_FILE}`,
      formatJson(project.manifest),
    );
    for (const dir of project.folderDirs) await writer.mkdir(`${ROOT_DIR}/${dir}`);
    for (const board of project.boards) {
      await writer.mkdir(`${ROOT_DIR}/${board.dir}`);
      const draft = await source.draft(board.boardId);
      await writer.writeFile(`${ROOT_DIR}/${board.draftPath}`, await drawingText(source, draft));
      if (board.revisions.length > 0)
        await writer.mkdir(`${ROOT_DIR}/${board.dir}/${REVISIONS_DIR}`);
      for (const revision of board.revisions) {
        await writer.mkdir(`${ROOT_DIR}/${revision.dir}`);
        const scene = await source.revisionScene(revision.revisionId);
        await writer.writeFile(
          `${ROOT_DIR}/${revision.scenePath}`,
          await drawingText(source, scene),
        );
        await writer.writeFile(
          `${ROOT_DIR}/${revision.pdfPath}`,
          await source.revisionPdf(revision.revisionId),
        );
        revisions += 1;
      }
      done += 1;
      options.onProgress?.(done, total);
      await breathe();
    }
  }
  await writer.close();
  return { startedAt, plan, boards: total, revisions };
}

/** The app's storage as a source for an export. */
export function storageSource(storage: Storage): ExportSource {
  return {
    async records() {
      const [projects, folders, boards, library] = await Promise.all([
        storage.projects.list(),
        storage.folders.listAll(),
        storage.boards.listAll(),
        storage.library.list(),
      ]);
      const revisions = new Map(
        await Promise.all(
          boards.map(
            async (board) => [board.id, await storage.revisions.listByBoard(board.id)] as const,
          ),
        ),
      );
      return { projects, folders, boards, revisions, library };
    },
    async draft(boardId) {
      const draft = await storage.drafts.get(boardId);
      return {
        elements: draft?.elements ?? [],
        appState: draft?.appState ?? {},
        fileIds: draft?.fileIds ?? [],
      };
    },
    async revisionScene(revisionId) {
      const revision = await storage.revisions.get(revisionId);
      const blob = revision ? await storage.blobs.get(revision.sceneBlob) : undefined;
      if (!revision || !blob)
        throw new Error(`The frozen board of revision ${revisionId} is missing`);
      const scene = parseExcalidrawFile(new TextDecoder().decode(blob.bytes), { keepView: true });
      return { elements: scene.elements, appState: scene.appState, fileIds: revision.fileIds };
    },
    async revisionPdf(revisionId) {
      return new Uint8Array((await storage.revisions.pdf(revisionId)).bytes);
    },
    async files(ids) {
      const found: SourceFile[] = [];
      for (const id of ids) {
        const record = await storage.blobs.get(id);
        if (record) {
          found.push({
            id,
            mimeType: record.mimeType,
            bytes: new Uint8Array(record.bytes),
            createdAt: record.createdAt,
          });
        }
      }
      return found;
    },
  };
}
