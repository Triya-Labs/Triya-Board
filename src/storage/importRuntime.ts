import type { ImportedExport, ImportedFile, ImportedScene } from "@/core/dataFormat";
import { FolderNames } from "@/core/dataFormat";
import { canonicalDraftContent, extractSearchText, referencedFileIds } from "@/core/draftContent";
import { serialiseExcalidrawFile } from "@/core/drawingFile";
import { sha256Hex } from "@/core/hash";
import { NAME_MAX_LENGTH } from "@/core/limits";
import type {
  BlobRecord,
  BoardRecord,
  DraftRecord,
  FolderRecord,
  ProjectRecord,
  RevisionRecord,
} from "@/core/model";
import { DEFAULT_BOARD_TITLE, UNFILED_PROJECT_ID } from "@/core/model";
import { normaliseNumber } from "@/core/numbering";
import { normaliseDescription, normaliseLabel } from "@/core/revisions";
import { bytesRecord } from "./blobRecords";
import type { TriyaDatabase } from "./generations";
import { addLibraryItems, imageRecords, libraryRecords } from "./libraryRuntime";
import { PDF_MIME_TYPE, SCENE_MIME_TYPE } from "./revisionsRuntime";
import type { ImportResult, ImportsRepository } from "./types";

/**
 * Import (EXP-3, ARCHITECTURE §10.2): an export that `readExport` has read and checked becomes
 * copies with new ids, in one transaction. Ids in the export only connect its records to each
 * other. Nothing that is already stored is changed.
 */

export interface ImportContext {
  readonly db: TriyaDatabase;
  readonly now: () => number;
  readonly newId: () => string;
}

const clean = (text: string, fallback: string) => {
  const trimmed = text.replace(/\s+/g, " ").trim().slice(0, NAME_MAX_LENGTH).trim();
  return trimmed === "" ? fallback : trimmed;
};

const arrayBuffer = (bytes: Uint8Array<ArrayBuffer>): ArrayBuffer =>
  bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer
    : bytes.slice().buffer;

/** A drawing made ready to store: hashes and search text are worked out before the transaction. */
interface PreparedScene {
  readonly scene: ImportedScene;
  readonly fileIds: string[];
  readonly hash: string;
  readonly searchText: string;
}

async function prepareScene(scene: ImportedScene): Promise<PreparedScene> {
  const elements = scene.elements.filter((element) => element.isDeleted !== true);
  return {
    scene: { ...scene, elements },
    fileIds: referencedFileIds(elements),
    hash: await sha256Hex(canonicalDraftContent(elements)),
    searchText: extractSearchText(elements),
  };
}

export function createImportsRepository({ db, now, newId }: ImportContext): ImportsRepository {
  return {
    async importExport(imported: ImportedExport): Promise<ImportResult> {
      const time = now();
      // Everything that needs hashing happens before the transaction starts, so the transaction
      // itself is nothing but reads and writes.
      const binaries = new Map<string, BlobRecord>();
      const addFiles = (files: readonly ImportedFile[], wanted: readonly string[]) => {
        const used = new Set(wanted);
        for (const file of files) {
          if (!used.has(file.id) || binaries.has(file.id)) continue;
          binaries.set(file.id, bytesRecord(file.id, arrayBuffer(file.bytes), file.mimeType, time));
        }
      };

      const projectIds = new Map<number, string>();
      const projectRecords: ProjectRecord[] = [];
      const folders: FolderRecord[] = [];
      const boards: BoardRecord[] = [];
      const drafts: DraftRecord[] = [];
      const revisions: RevisionRecord[] = [];
      /** Folders at the root of Unfiled, whose names are made unique against what is there. */
      const unfiledRootFolders: FolderRecord[] = [];
      let boardCount = 0;

      for (const [index, project] of imported.projects.entries()) {
        const projectId = project.builtIn ? UNFILED_PROJECT_ID : newId();
        projectIds.set(index, projectId);
        if (!project.builtIn) {
          projectRecords.push({
            id: projectId,
            name: clean(project.name, "Untitled project"),
            numberPrefix: project.numberPrefix.trim(),
            revisionScheme: project.revisionScheme,
            ...(project.revisionScheme === "custom"
              ? { customRevisionLabels: [...(project.customRevisionLabels ?? [])] }
              : {}),
            defaultStripVariant: project.defaultStripVariant,
            createdAt: project.createdAt,
            updatedAt: project.updatedAt,
            trashedAt: null,
          });
        }

        const folderIds = new Map<string, string>();
        for (const folder of project.folders) {
          const id = newId();
          folderIds.set(folder.key, id);
          const record: FolderRecord = {
            id,
            projectId,
            parentId: folder.parentKey === null ? null : (folderIds.get(folder.parentKey) ?? null),
            name: clean(folder.name, "New folder"),
            sortKey: String(folder.createdAt).padStart(15, "0"),
            createdAt: folder.createdAt,
            updatedAt: folder.updatedAt,
            trashedAt: null,
          };
          folders.push(record);
          if (project.builtIn && record.parentId === null) unfiledRootFolders.push(record);
        }

        for (const board of project.boards) {
          boardCount += 1;
          const boardId = newId();
          const draft = await prepareScene(board.draft);
          addFiles(board.draft.files, draft.fileIds);
          let issuedHash: string | null = null;
          for (const [position, revision] of board.revisions.entries()) {
            const frozen = await prepareScene(revision.scene);
            addFiles(revision.scene.files, frozen.fileIds);
            const sceneBytes = new TextEncoder().encode(
              serialiseExcalidrawFile({
                elements: frozen.scene.elements,
                appState: frozen.scene.appState,
              }),
            ).buffer as ArrayBuffer;
            const pdfBytes = arrayBuffer(revision.pdf);
            const [sceneBlob, pdfBlob] = await Promise.all([
              sha256Hex(sceneBytes),
              sha256Hex(pdfBytes),
            ]);
            binaries.set(sceneBlob, bytesRecord(sceneBlob, sceneBytes, SCENE_MIME_TYPE, time));
            binaries.set(pdfBlob, bytesRecord(pdfBlob, pdfBytes, PDF_MIME_TYPE, time));
            revisions.push({
              id: newId(),
              boardId,
              seq: position + 1,
              label: normaliseLabel(revision.label),
              date: revision.date,
              description: normaliseDescription(revision.description),
              sceneBlob,
              pdfBlob,
              fileIds: frozen.fileIds,
              pdfEngine: revision.pdfEngine,
              pdfFileName: revision.pdfFileName,
              contentHash: frozen.hash,
              issuedAt: revision.issuedAt,
              trashedAt: null,
            });
            issuedHash = frozen.hash;
          }
          boards.push({
            id: boardId,
            projectId,
            folderId: board.folderKey === null ? null : (folderIds.get(board.folderKey) ?? null),
            title: clean(board.title, DEFAULT_BOARD_TITLE),
            number: normaliseNumber(board.number),
            stripVariant: board.stripVariant,
            searchText: draft.searchText,
            draftHash: draft.hash,
            issuedHash,
            // Copies keep their dates, so they do not crowd the boards opened lately (HOME-1).
            lastOpenedAt: board.updatedAt,
            createdAt: board.createdAt,
            updatedAt: board.updatedAt,
            trashedAt: null,
          });
          drafts.push({
            boardId,
            elements: draft.scene.elements,
            appState: draft.scene.appState,
            fileIds: draft.fileIds,
            savedAt: board.updatedAt,
          });
        }
      }

      // The export's library is merged into the personal library (STO-4).
      const libraryItems = libraryRecords(
        (imported.library?.items ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          elements: item.elements,
          ...(item.created > 0 ? { createdAt: item.created } : {}),
        })),
        time,
        newId,
      );
      const libraryImages = imageRecords(imported.library?.files ?? [], time);

      const tables = [
        db.projects,
        db.folders,
        db.boards,
        db.drafts,
        db.revisions,
        db.library,
        db.blobs,
      ];
      return db.transaction("rw", tables, async () => {
        // Copies sit beside what is there under names of their own, never merged into it.
        const live = (await db.projects.toArray()).filter((project) => project.trashedAt === null);
        const projectNames = new FolderNames(live.map((project) => project.name));
        const named = projectRecords.map((project) => ({
          ...project,
          name: projectNames.claim(project.name),
        }));
        const unfiledNames = new FolderNames(
          (await db.folders.where("projectId").equals(UNFILED_PROJECT_ID).toArray())
            .filter((folder) => folder.trashedAt === null && folder.parentId === null)
            .map((folder) => folder.name),
        );
        const renamed = new Map(
          unfiledRootFolders.map((folder) => [folder.id, unfiledNames.claim(folder.name)]),
        );

        const keys = [...binaries.keys()];
        const stored = await db.blobs.bulkGet(keys);
        const missing = keys.flatMap((key, index) => {
          const record = binaries.get(key);
          return stored[index] || !record ? [] : [record];
        });
        // The binaries and the records that first refer to them go in together (D-024).
        if (missing.length > 0) await db.blobs.bulkAdd(missing);
        await db.projects.bulkAdd(named);
        await db.folders.bulkAdd(
          folders.map((folder) => {
            const name = renamed.get(folder.id);
            return name === undefined ? folder : { ...folder, name };
          }),
        );
        await db.boards.bulkAdd(boards);
        await db.drafts.bulkAdd(drafts);
        await db.revisions.bulkAdd(revisions);
        const library = await addLibraryItems(db, libraryItems, libraryImages);

        const ids = [...new Set(projectIds.values())];
        const nameOf = new Map(named.map((project) => [project.id, project.name]));
        return {
          projectIds: ids,
          projectNames: ids.map((id) => nameOf.get(id) ?? "Unfiled"),
          boards: boardCount,
          revisions: revisions.length,
          libraryItems: library.added.length,
        };
      });
    },
  };
}
