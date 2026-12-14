import { canonicalDraftContent, extractSearchText, referencedFileIds } from "@/core/draftContent";
import { parseExcalidrawFile, serialiseExcalidrawFile } from "@/core/drawingFile";
import { sha256Hex } from "@/core/hash";
import { NAME_MAX_LENGTH } from "@/core/limits";
import type {
  BlobRecord,
  BoardRecord,
  DraftRecord,
  PersistedAppState,
  RevisionRecord,
  StoredElement,
  TrashedDraft,
} from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import {
  inIssueOrder,
  isDuplicateLabel,
  isRevisionDate,
  latestRevision,
  nextSeq,
  normaliseDescription,
  normaliseLabel,
} from "@/core/revisions";
import type { SceneElement } from "@/core/sheets";
import { findSheets } from "@/core/sheets";
import { boardDisplayName } from "@/core/tree";
import { blobRecord, bytesRecord, storedFile } from "./blobRecords";
import { BoardNotFoundError } from "./errors";
import type { TriyaDatabase } from "./generations";
import {
  DuplicateRevisionLabelError,
  InvalidRevisionError,
  NotLatestRevisionError,
  RevisionNotFoundError,
} from "./revisionErrors";
import type { TrashEntryWriter } from "./trashRuntime";
import type { NewBoard, RevisionsRepository, RevisionToIssue } from "./types";

/**
 * Revisions (REV-1 … REV-10, ARCHITECTURE §7.3, §7.4).
 *
 * A revision is three things in storage: a row in `revisions`, the frozen board as a standard
 * `.excalidraw` document in the blob store, and the PDF generated at issue, also in the blob
 * store. The images the frozen board uses are the same blobs the draft uses (IN-5). Every
 * operation here is one transaction.
 */

export const SCENE_MIME_TYPE = "application/vnd.excalidraw+json";
export const PDF_MIME_TYPE = "application/pdf";

/** What a board starts with when it is made from a revision. */
type BoardContent = Pick<DraftRecord, "elements" | "appState" | "fileIds"> &
  Pick<BoardRecord, "draftHash" | "searchText">;

export interface RevisionsContext {
  readonly db: TriyaDatabase;
  readonly now: () => number;
  readonly newId: () => string;
  readonly addTrashEntry: TrashEntryWriter;
  /**
   * Creates a board with a drawing. Must run inside a transaction over projects, folders,
   * boards, drafts and settings.
   */
  readonly insertBoard: (
    input: NewBoard,
    id: string,
    content: BoardContent,
  ) => Promise<BoardRecord>;
}

const isLive = (record: { readonly trashedAt: number | null }) => record.trashedAt === null;

/**
 * Every board's latest revision that is not in the Trash. Small rows: the frozen board and its
 * PDF are blobs elsewhere, so this stays cheap.
 */
async function latestRevisions(db: TriyaDatabase): Promise<Map<string, RevisionRecord>> {
  const latest = new Map<string, RevisionRecord>();
  await db.revisions.each((revision) => {
    if (!isLive(revision)) return;
    const current = latest.get(revision.boardId);
    if (!current || current.seq < revision.seq) latest.set(revision.boardId, revision);
  });
  return latest;
}

/** A board's revisions that are not in the Trash, oldest first. Runs in any transaction. */
export async function liveRevisionsOf(
  db: TriyaDatabase,
  boardId: string,
): Promise<RevisionRecord[]> {
  const revisions = await db.revisions.where("boardId").equals(boardId).toArray();
  return inIssueOrder(revisions.filter(isLive));
}

/** The frozen board inside a stored scene document. */
function readScene(record: BlobRecord | undefined): {
  elements: readonly StoredElement[];
  appState: PersistedAppState;
} {
  if (!record) throw new Error("The frozen board of this revision is missing from storage");
  const parsed = parseExcalidrawFile(new TextDecoder().decode(record.bytes), { keepView: true });
  return { elements: parsed.elements, appState: parsed.appState };
}

export function createRevisionsRepository(context: RevisionsContext): RevisionsRepository {
  const { db, now, newId, addTrashEntry, insertBoard } = context;

  const liveRevision = async (id: string): Promise<RevisionRecord> => {
    const revision = await db.revisions.get(id);
    if (!revision || !isLive(revision)) throw new RevisionNotFoundError(id);
    return revision;
  };

  const liveBoard = async (id: string): Promise<BoardRecord> => {
    const board = await db.boards.get(id);
    if (!board || !isLive(board)) throw new BoardNotFoundError(id);
    return board;
  };

  return {
    listByBoard: (boardId) => liveRevisionsOf(db, boardId),

    async latestLabels() {
      const latest = await latestRevisions(db);
      return new Map([...latest].map(([boardId, revision]) => [boardId, revision.label]));
    },

    async latestIssues() {
      const latest = await latestRevisions(db);
      return new Map(
        [...latest].map(([boardId, { label, date }]) => [boardId, { label, date }] as const),
      );
    },

    async get(id) {
      const revision = await db.revisions.get(id);
      return revision && isLive(revision) ? revision : undefined;
    },

    async issue(input: RevisionToIssue) {
      const label = normaliseLabel(input.label);
      if (label === "") throw new InvalidRevisionError("A revision needs a label");
      if (!isRevisionDate(input.date)) {
        throw new InvalidRevisionError("A revision's date must be a calendar date, YYYY-MM-DD");
      }
      // Everything that needs time or hashing happens before the transaction starts, so the
      // transaction itself is nothing but reads and writes.
      const elements = input.elements.filter((element) => element.isDeleted !== true);
      const fileIds = referencedFileIds(elements);
      const sceneBytes = new TextEncoder().encode(
        serialiseExcalidrawFile({ elements, appState: input.appState }),
      ).buffer as ArrayBuffer;
      const [sceneBlob, pdfBlob, contentHash] = await Promise.all([
        sha256Hex(sceneBytes),
        sha256Hex(input.pdf),
        sha256Hex(canonicalDraftContent(elements)),
      ]);
      const searchText = extractSearchText(elements);
      const time = now();
      const wanted = new Set(fileIds);
      const offered = await Promise.all(
        input.files.filter((file) => wanted.has(file.id)).map((file) => blobRecord(file, time)),
      );
      const binaries: BlobRecord[] = [
        bytesRecord(sceneBlob, sceneBytes, SCENE_MIME_TYPE, time),
        bytesRecord(pdfBlob, input.pdf, PDF_MIME_TYPE, time),
        ...offered,
      ];
      const id = newId();

      return db.transaction("rw", db.boards, db.drafts, db.revisions, db.blobs, async () => {
        const board = await liveBoard(input.boardId);
        const existing = await liveRevisionsOf(db, board.id);
        if (
          isDuplicateLabel(
            label,
            existing.map((revision) => revision.label),
          )
        ) {
          throw new DuplicateRevisionLabelError(label);
        }

        // The binaries and the record that first refers to them go in together, so the sweep
        // that follows an emptied Trash can never find them unreferenced (DECISIONS D-024).
        const stored = await db.blobs.bulkGet(binaries.map((record) => record.hash));
        const missing = new Map<string, BlobRecord>();
        binaries.forEach((record, index) => {
          if (!stored[index]) missing.set(record.hash, record);
        });
        if (missing.size > 0) await db.blobs.bulkAdd([...missing.values()]);

        const revision: RevisionRecord = {
          id,
          boardId: board.id,
          seq: nextSeq(existing),
          label,
          date: input.date,
          description: normaliseDescription(input.description),
          sceneBlob,
          pdfBlob,
          fileIds,
          pdfEngine: input.pdfEngine,
          pdfFileName: input.pdfFileName,
          contentHash,
          issuedAt: time,
          trashedAt: null,
        };
        await db.revisions.add(revision);
        // The draft is now exactly what was frozen: nothing is unissued (REV-9).
        await db.drafts.put({
          boardId: board.id,
          elements,
          appState: input.appState,
          fileIds,
          savedAt: time,
        });
        const issued: BoardRecord = {
          ...board,
          searchText,
          draftHash: contentHash,
          issuedHash: contentHash,
          updatedAt: time,
        };
        await db.boards.put(issued);
        return { revision, board: issued };
      });
    },

    async updateDescription(id, description) {
      return db.transaction("rw", db.revisions, async () => {
        const revision = await liveRevision(id);
        const corrected: RevisionRecord = {
          ...revision,
          description: normaliseDescription(description),
        };
        await db.revisions.put(corrected);
        return corrected;
      });
    },

    async withdraw(id) {
      const tables = [db.projects, db.folders, db.boards, db.revisions, db.trash];
      return db.transaction("rw", tables, async () => {
        const revision = await liveRevision(id);
        const board = await liveBoard(revision.boardId);
        const live = await liveRevisionsOf(db, board.id);
        if (latestRevision(live)?.id !== id) throw new NotLatestRevisionError();
        const time = now();
        await db.revisions.put({ ...revision, trashedAt: time });
        // "Changes since" now counts from the revision before, or from nothing (REV-9).
        const previous = live.at(-2);
        const updated: BoardRecord = {
          ...board,
          issuedHash: previous?.contentHash ?? null,
          updatedAt: time,
        };
        await db.boards.put(updated);
        const entry = await addTrashEntry(
          "revision",
          id,
          `Rev ${revision.label} of ${boardDisplayName(board)}`,
          { projectId: board.projectId, parentId: board.folderId },
          { projectIds: [], folderIds: [], boardIds: [], revisionIds: [id] },
          time,
        );
        return { entry, board: updated };
      });
    },

    async restoreIntoBoard(id) {
      const tables = [
        db.projects,
        db.folders,
        db.boards,
        db.drafts,
        db.revisions,
        db.blobs,
        db.trash,
      ];
      return db.transaction("rw", tables, async () => {
        const revision = await liveRevision(id);
        const board = await liveBoard(revision.boardId);
        const scene = readScene(await db.blobs.get(revision.sceneBlob));
        const time = now();

        // The draft that is replaced goes to the Trash, whole (REV-8, TRASH-1).
        const replaced = await db.drafts.get(board.id);
        const draft: TrashedDraft = {
          boardId: board.id,
          elements: replaced?.elements ?? [],
          appState: replaced?.appState ?? {},
          fileIds: replaced?.fileIds ?? [],
          savedAt: replaced?.savedAt ?? time,
          draftHash: board.draftHash,
          searchText: board.searchText,
        };
        const entry = await addTrashEntry(
          "draft",
          board.id,
          `Draft of ${boardDisplayName(board)}`,
          { projectId: board.projectId, parentId: board.folderId },
          { projectIds: [], folderIds: [], boardIds: [] },
          time,
          { draft },
        );

        await db.drafts.put({
          boardId: board.id,
          elements: scene.elements,
          appState: scene.appState,
          fileIds: revision.fileIds,
          savedAt: time,
        });
        // The history is untouched: the sequence continues from the latest revision, and the
        // board has unissued changes unless it was the latest that was restored.
        const updated: BoardRecord = {
          ...board,
          draftHash: revision.contentHash,
          searchText: extractSearchText(scene.elements),
          updatedAt: time,
        };
        await db.boards.put(updated);
        return { entry, board: updated };
      });
    },

    async openAsNewBoard(id) {
      const tables = [
        db.projects,
        db.folders,
        db.boards,
        db.drafts,
        db.settings,
        db.revisions,
        db.blobs,
      ];
      return db.transaction("rw", tables, async () => {
        const revision = await liveRevision(id);
        const source = await liveBoard(revision.boardId);
        const scene = readScene(await db.blobs.get(revision.sceneBlob));
        // Next to the board it came from; a board can only be open while its place exists.
        const project = await db.projects.get(source.projectId);
        const folder = source.folderId === null ? undefined : await db.folders.get(source.folderId);
        const placeIsLive =
          project !== undefined &&
          isLive(project) &&
          (source.folderId === null || (folder !== undefined && isLive(folder)));
        const suffix = ` (from Rev ${revision.label})`;
        const created = await insertBoard(
          {
            projectId: placeIsLive ? source.projectId : UNFILED_PROJECT_ID,
            folderId: placeIsLive ? source.folderId : null,
            title: source.title.slice(0, NAME_MAX_LENGTH - suffix.length) + suffix,
            // A number names one document (DOC-1): the new board gets its own when the user
            // gives it one.
            number: null,
          },
          newId(),
          {
            elements: scene.elements,
            appState: scene.appState,
            fileIds: revision.fileIds,
            draftHash: revision.contentHash,
            searchText: extractSearchText(scene.elements),
          },
        );
        // It looks like the sheets it came from: the same title strip.
        const board: BoardRecord = { ...created, stripVariant: source.stripVariant };
        await db.boards.put(board);
        return board;
      });
    },

    async scene(id) {
      const revision = await liveRevision(id);
      const scene = readScene(await db.blobs.get(revision.sceneBlob));
      const files = await db.blobs.bulkGet([...revision.fileIds]);
      return { ...scene, files: files.flatMap((record) => (record ? [storedFile(record)] : [])) };
    },

    async sheetCount(id) {
      const revision = await liveRevision(id);
      const scene = readScene(await db.blobs.get(revision.sceneBlob));
      return findSheets(scene.elements as unknown as readonly SceneElement[]).length;
    },

    async pdf(id) {
      const revision = await liveRevision(id);
      const record = await db.blobs.get(revision.pdfBlob);
      if (!record) throw new Error("The PDF of this revision is missing from storage");
      return { bytes: record.bytes, fileName: revision.pdfFileName };
    },
  };
}
