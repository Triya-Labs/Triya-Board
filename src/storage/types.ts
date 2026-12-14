import type { BackupRecord, BackupStatus } from "@/core/backup";
import type { ImportedExport } from "@/core/dataFormat";
import type { LibraryFileImage } from "@/core/library";
import type {
  BlobRecord,
  BoardRecord,
  DraftRecord,
  FolderRecord,
  LibraryItemRecord,
  PersistedAppState,
  ProjectRecord,
  RevisionRecord,
  RevisionScheme,
  SettingsMap,
  StoredElement,
  StoredFile,
  StripVariant,
  ThumbnailRecord,
  TrashRecord,
} from "@/core/model";
import type { UsedNumber } from "@/core/numbering";

/**
 * The storage layer as the rest of the app sees it (ARCHITECTURE §5). UI code calls these
 * repositories and never touches the database itself.
 */
export interface Storage {
  /** The format generation the data is in (ARCHITECTURE §5.5). */
  readonly generation: number;
  readonly projects: ProjectsRepository;
  readonly folders: FoldersRepository;
  readonly boards: BoardsRepository;
  readonly drafts: DraftsRepository;
  readonly revisions: RevisionsRepository;
  readonly blobs: BlobsRepository;
  readonly trash: TrashRepository;
  readonly settings: SettingsRepository;
  readonly backup: BackupRepository;
  readonly imports: ImportsRepository;
  readonly library: LibraryRepository;
  /** Board thumbnails, a cache that is in no export (Phase 18). */
  readonly thumbnails: ThumbnailsRepository;
  /** Closes the database. For tests. */
  close(): void;
}

export interface NewProject {
  /** A blank name becomes "Untitled project". */
  readonly name: string;
  /** Prefix for document numbers, such as "SK-". Defaults to none (DOC-2). */
  readonly numberPrefix?: string;
  /** Defaults to A-B-C (REV-3). */
  readonly revisionScheme?: RevisionScheme;
  /** The labels of the "custom" scheme, in order. Ignored for the other schemes. */
  readonly customRevisionLabels?: readonly string[];
  /** The title strip of boards that have not chosen their own. Defaults to minimal (TTL-1). */
  readonly defaultStripVariant?: StripVariant;
}

/** A place in the tree: the root of a project, or a folder in it (ORG-1). */
export interface Place {
  readonly projectId: string;
  /** Null for the root of the project. */
  readonly folderId: string | null;
}

export interface ProjectsRepository {
  /** Creates a project. Its settings can be changed later; its boards are not affected. */
  create(input: NewProject): Promise<ProjectRecord>;
  get(id: string): Promise<ProjectRecord | undefined>;
  /** Projects that are not in the Trash, the built-in Unfiled project first. */
  list(): Promise<ProjectRecord[]>;
  /**
   * Changes a project's name or settings. The built-in Unfiled project keeps its name and its
   * defaults (ORG-4) and rejects this with `BuiltInProjectError`.
   */
  update(id: string, changes: Partial<NewProject>): Promise<ProjectRecord>;
}

export interface NewFolder {
  readonly projectId: string;
  readonly parentId?: string | null;
  readonly name: string;
}

export interface FoldersRepository {
  create(input: NewFolder): Promise<FolderRecord>;
  get(id: string): Promise<FolderRecord | undefined>;
  /** Folders of a project that are not in the Trash, in sibling order. */
  listByProject(projectId: string): Promise<FolderRecord[]>;
  /** Every folder that is not in the Trash, in all projects. */
  listAll(): Promise<FolderRecord[]>;
  /** Sets the name. A blank name becomes "New folder". */
  rename(id: string, name: string): Promise<FolderRecord>;
  /**
   * Moves a folder, with everything in it, into another folder or to the root of a project
   * (ORG-2), in one transaction. A folder cannot go into itself or below itself
   * (`InvalidMoveError`).
   */
  move(id: string, to: Place): Promise<FolderRecord>;
}

export interface NewBoard {
  /** Defaults to the Unfiled project. */
  readonly projectId?: string;
  readonly folderId?: string | null;
  /** Defaults to "Untitled sketch". */
  readonly title?: string;
  /** Document number. Defaults to none (DOC-1). */
  readonly number?: string | null;
}

/** A drawing from outside the app that becomes a new board (EXP-5). */
export interface SceneToImport {
  readonly title: string;
  readonly elements: readonly StoredElement[];
  /** Saved app state the drawing came with. The drawing style used last fills what is missing. */
  readonly appState: PersistedAppState;
  /** The images the elements use, keyed by the file ids the elements carry. */
  readonly files: readonly StoredFile[];
}

export interface BoardChanges {
  /** A blank title becomes "Untitled sketch". */
  readonly title?: string;
  /** A blank number or null removes the number. */
  readonly number?: string | null;
  /** The board's own title strip, or null to follow its project's default (TTL-1). */
  readonly stripVariant?: StripVariant | null;
}

export interface BoardsRepository {
  /**
   * Creates a board together with its empty draft. The draft starts in the drawing style used
   * last (CAN-2).
   */
  create(input?: NewBoard): Promise<BoardRecord>;
  /**
   * On the very first launch on this device, creates the first blank board in Unfiled and returns
   * it (HOME-3). On every later call it returns null. Safe when two windows start at once.
   *
   * A caller that has already shown a blank canvas passes the id it chose for the board. Asking
   * again with the same id returns that board, so the call can be repeated.
   */
  createFirstBoardOnFirstRun(id?: string): Promise<BoardRecord | null>;
  /** A board that is not in the Trash. */
  get(id: string): Promise<BoardRecord | undefined>;
  /** Boards that are not in the Trash, most recently opened first. */
  listRecent(): Promise<BoardRecord[]>;
  /** Every board that is not in the Trash, in no particular order. */
  listAll(): Promise<BoardRecord[]>;
  /** Sets the title. A blank title becomes "Untitled sketch". */
  rename(id: string, title: string): Promise<BoardRecord>;
  /**
   * Sets the title, the document number, the title strip, or any of them (DOC-1, TTL-1). A
   * number another board of the project already has is stored all the same: duplicates warn,
   * they do not block (DOC-3).
   */
  update(id: string, changes: BoardChanges): Promise<BoardRecord>;
  /**
   * Moves a board to another folder, project or Unfiled (ORG-2). Its title, number and history
   * go with it unchanged (ORG-3).
   */
  move(id: string, to: Place): Promise<BoardRecord>;
  /**
   * The document numbers in use in a project, on boards in the Trash too: a restored board must
   * not bring back a number that has been given out since (DOC-2).
   */
  numbersInProject(projectId: string): Promise<UsedNumber[]>;
  /**
   * Creates a board in Unfiled from a drawing, with its images, in one transaction (EXP-5). The
   * board has no number and no revisions.
   */
  importScene(scene: SceneToImport): Promise<BoardRecord>;
  /** Records that the board was opened now. */
  markOpened(id: string): Promise<void>;
}

export interface DraftToSave {
  readonly boardId: string;
  readonly elements: readonly StoredElement[];
  readonly appState: PersistedAppState;
  /**
   * Files (images) the elements use that may not be stored yet. Files already stored are left
   * as they are. A file the elements use that is neither here nor stored (an image that is still
   * loading, or failed to load) does not stop the save; supply it with a later one.
   */
  readonly files: readonly StoredFile[];
}

/** A draft as it was just saved. */
export interface SavedDraft extends DraftRecord {
  /** The board's draft hash after this save: what "changes since Rev X" is told by (REV-9). */
  readonly draftHash: string;
  /**
   * Files the elements use that are not in the blob store after this save: they were not stored
   * before and were not supplied. A caller that holds one of them supplies it with another save.
   */
  readonly missingFileIds: readonly string[];
}

export interface DraftsRepository {
  get(boardId: string): Promise<DraftRecord | undefined>;
  /**
   * Saves a draft: the draft itself, any new files, and the board's search text, draft hash and
   * modified time, in one transaction (ARCHITECTURE §5.3). Either all of it is stored or none.
   *
   * A board that is in the Trash is saved too: a window that still has it open keeps the copy
   * in the Trash up to date instead of losing what is drawn there.
   */
  save(draft: DraftToSave): Promise<SavedDraft>;
}

/** Everything that is frozen when a revision is issued (REV-1, REV-4). */
export interface RevisionToIssue {
  readonly boardId: string;
  /** Must not be blank, and not a label the board already has (REV-3). */
  readonly label: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly description: string;
  /**
   * The whole board as it is frozen, scratch space included, with its title strips already
   * saying the new label and date. It also becomes the board's draft.
   */
  readonly elements: readonly StoredElement[];
  readonly appState: PersistedAppState;
  /** Files (images) the elements use that may not be stored yet. */
  readonly files: readonly StoredFile[];
  /** The PDF generated from exactly these elements. */
  readonly pdf: ArrayBuffer;
  readonly pdfEngine: string;
  readonly pdfFileName: string;
}

/** A revision as it was just stored, and its board as it is now. */
export interface RevisionChange {
  readonly revision: RevisionRecord;
  readonly board: BoardRecord;
}

/** Something that went to the Trash, and the board as it is now. */
export interface TrashedFromBoard {
  readonly entry: TrashRecord;
  readonly board: BoardRecord;
}

/** A frozen revision in the form the canvas opens it. */
export interface RevisionScene {
  readonly elements: readonly StoredElement[];
  readonly appState: PersistedAppState;
  readonly files: readonly StoredFile[];
}

/** A stored PDF, byte for byte as it was generated at issue. */
export interface StoredPdf {
  readonly bytes: ArrayBuffer;
  readonly fileName: string;
}

/**
 * Revisions (REV-1 … REV-10, ARCHITECTURE §7). A revision's content is written once; nothing
 * here changes it afterwards, and its PDF is never generated again.
 */
export interface RevisionsRepository {
  /** A board's revisions that are not in the Trash, oldest first. */
  listByBoard(boardId: string): Promise<RevisionRecord[]>;
  /** A revision that is not in the Trash. */
  get(id: string): Promise<RevisionRecord | undefined>;
  /**
   * Issues a revision: the frozen board, its PDF and the revision record are stored, the draft
   * is replaced by the frozen board and the board is marked as having no unissued changes, all
   * in one transaction (ARCHITECTURE §7.3). Either all of it is stored or none.
   *
   * Rejects with `DuplicateRevisionLabelError` for a label the board has, and with
   * `InvalidRevisionError` for a blank label or a date that is not one.
   */
  issue(input: RevisionToIssue): Promise<RevisionChange>;
  /** Corrects the description, the one thing that can change after issue (REV-5). */
  updateDescription(id: string, description: string): Promise<RevisionRecord>;
  /**
   * Withdraws the board's latest revision to the Trash (REV-6). Its label is free again and the
   * board's "changes since" falls back to the revision before it. Any other revision is refused
   * with `NotLatestRevisionError`.
   */
  withdraw(id: string): Promise<TrashedFromBoard>;
  /**
   * Makes a revision's frozen board the board's draft (REV-8). The draft it replaces goes to
   * the Trash; the board's history and its sequence stay as they are.
   */
  restoreIntoBoard(id: string): Promise<TrashedFromBoard>;
  /**
   * Creates a board from a revision's frozen board, next to the board it came from, with no
   * revisions and no number of its own (REV-8).
   */
  openAsNewBoard(id: string): Promise<BoardRecord>;
  /** The frozen board of a revision, with its images (REV-7). */
  scene(id: string): Promise<RevisionScene>;
  /** The PDF stored when the revision was issued (REV-7). */
  pdf(id: string): Promise<StoredPdf>;
}

export interface BlobsRepository {
  /**
   * Stores a binary under the SHA-256 of its bytes, once, and returns that key.
   *
   * A binary nothing refers to is removed the next time the Trash is emptied. Whatever is to
   * keep it (a draft, a revision, a library item) must be written before that can happen; a
   * write that stores the binary and its first reference in one transaction is always safe.
   */
  put(blob: Blob, mimeType: string): Promise<string>;
  get(hash: string): Promise<BlobRecord | undefined>;
  /** The files stored under these keys. Unknown keys are left out. */
  getFiles(hashes: readonly string[]): Promise<StoredFile[]>;
  /** Which of these keys are stored. */
  existing(hashes: readonly string[]): Promise<Set<string>>;
}

/** Where a restored item went. */
export interface RestoreResult {
  readonly entry: TrashRecord;
  readonly projectId: string;
  /** The folder it is in now, or null at the root of the project. */
  readonly parentId: string | null;
  /** True when its original place was gone and it went to Unfiled instead. */
  readonly movedToUnfiled: boolean;
}

/** What a permanent deletion removed. */
export interface PurgeResult {
  /** Trash entries removed. */
  readonly entries: number;
  readonly boards: number;
  readonly folders: number;
  readonly projects: number;
  /** Stored binaries nothing referred to any more. */
  readonly blobs: number;
}

/**
 * The Trash (TRASH-1, TRASH-2, ARCHITECTURE §7.5). Deleting anything moves it here; it leaves
 * for good only through `empty()` or when its 30 days are over.
 */
export interface TrashRepository {
  /** Entries in the Trash, most recently deleted first. */
  list(): Promise<TrashRecord[]>;
  count(): Promise<number>;
  trashBoard(id: string): Promise<TrashRecord>;
  /** Moves a folder to the Trash together with every folder and board in it, as one entry. */
  trashFolder(id: string): Promise<TrashRecord>;
  /**
   * Moves a project to the Trash together with its folders and boards, as one entry. The
   * built-in Unfiled project cannot be deleted (`BuiltInProjectError`).
   */
  trashProject(id: string): Promise<TrashRecord>;
  /** Moves an item of the personal library to the Trash (LIB-2, DECISIONS D-011). */
  trashLibraryItem(id: string): Promise<TrashRecord>;
  /**
   * Puts an entry back, with everything that went to the Trash with it: where it was, or in
   * Unfiled if that place no longer exists.
   *
   * A replaced draft becomes its board's draft again, and the draft it replaces takes its place
   * in the Trash. A withdrawn revision comes back only if its label is still free and it would
   * again be the board's latest (REV-6). What cannot be put back is refused with
   * `RestoreBlockedError`, which says why, and stays in the Trash.
   */
  restore(entryId: string): Promise<RestoreResult>;
  /** Removes everything in the Trash for good, and then the binaries nothing refers to. */
  empty(): Promise<PurgeResult>;
  /** Removes the entries whose 30 days are over. Called at start-up and once a day. */
  purgeExpired(): Promise<PurgeResult>;
}

export interface SettingsRepository {
  get<K extends keyof SettingsMap>(key: K): Promise<SettingsMap[K] | undefined>;
  set<K extends keyof SettingsMap>(key: K, value: SettingsMap[K]): Promise<void>;
}

/** The backup status as it is now (STO-3). */
export interface BackupReport {
  readonly status: BackupStatus;
  readonly record: BackupRecord;
  /** Changes have gone about a week without a backup, and the reminder was not put off today. */
  readonly reminderDue: boolean;
}

/**
 * Backup bookkeeping (STO-3, ARCHITECTURE §10.4). Every change to what an export holds is
 * noted by the storage layer itself; a full export records a backup.
 */
export interface BackupRepository {
  report(): Promise<BackupReport>;
  /**
   * Records a full backup whose reading began at `startedAt`. Changes made after that are still
   * changes. A partial export is not a backup and is not recorded.
   */
  recordFullBackup(startedAt: number): Promise<BackupReport>;
  /** Puts the reminder off for a day. */
  dismissReminder(): Promise<void>;
}

/** What an import created. */
export interface ImportResult {
  /** The projects created, by id; the built-in Unfiled project when content went there. */
  readonly projectIds: readonly string[];
  /** The names they were given, a suffix added where a project of the same name exists. */
  readonly projectNames: readonly string[];
  readonly boards: number;
  readonly revisions: number;
  /** Library items added to the personal library; ones it already had are not counted. */
  readonly libraryItems: number;
}

export interface ImportsRepository {
  /**
   * Imports an export that has been read and checked (EXP-3). Everything becomes a copy with new
   * ids; nothing is merged into what is there. A project whose name is taken gets " (2)", " (3)",
   * …; what the export had in Unfiled goes into Unfiled. The export's library is merged into the
   * personal library by item id, skipping items it has (STO-4). All of it is written in one
   * transaction, or none of it.
   */
  importExport(imported: ImportedExport): Promise<ImportResult>;
}

/** An item to add to the personal library. */
export interface NewLibraryItem {
  /** The id it had in the file it came from. A new one is made when there is none. */
  readonly id?: string;
  /** A blank name becomes "Untitled item". */
  readonly name: string;
  readonly elements: readonly StoredElement[];
  /** When it was made. Now, when not given. */
  readonly createdAt?: number;
}

export interface LibraryAddResult {
  /** The items stored, in the order given. */
  readonly added: readonly LibraryItemRecord[];
  /** Items left out because the library already had them, in the Trash too. */
  readonly skipped: number;
}

/**
 * The personal library (LIB-2, ARCHITECTURE §10.5): one per device, shared by all boards. Items
 * are deleted through `trash.trashLibraryItem`.
 */
export interface LibraryRepository {
  /** The items that are not in the Trash, newest first. */
  list(): Promise<LibraryItemRecord[]>;
  /**
   * Adds items, with the pictures they show, in one transaction. Merged by item id: an item the
   * library has, in the Trash too, is skipped. Pictures that are stored already are left alone.
   */
  add(
    items: readonly NewLibraryItem[],
    files?: readonly LibraryFileImage[],
  ): Promise<LibraryAddResult>;
  /** Sets an item's name. A blank name becomes "Untitled item". */
  rename(id: string, name: string): Promise<LibraryItemRecord>;
}

/** A board's picture as it is handed to storage. */
export type NewThumbnail = Omit<ThumbnailRecord, "madeAt">;

/**
 * Board thumbnails (UI-19, D-075): pictures made on this device, a cache. Writes here are not the
 * user's work: they change no backup status, nothing in an export and nothing in the mirror.
 */
export interface ThumbnailsRepository {
  get(boardId: string): Promise<ThumbnailRecord | undefined>;
  /** Which draft each stored picture was made from, by board id. Reads no picture's bytes. */
  versions(): Promise<Map<string, string>>;
  /** Stores a board's picture in place of the one before. False when the board is gone. */
  put(picture: NewThumbnail): Promise<boolean>;
  /** Drops a board's picture, as for a board that has nothing on it any more. */
  forget(boardId: string): Promise<void>;
}
