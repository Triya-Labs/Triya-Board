import type {
  BlobRecord,
  BoardRecord,
  DraftRecord,
  FolderRecord,
  PersistedAppState,
  ProjectRecord,
  SettingsMap,
  StoredElement,
  StoredFile,
} from "@/core/model";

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
  readonly blobs: BlobsRepository;
  readonly settings: SettingsRepository;
  /** Closes the database. For tests. */
  close(): void;
}

export interface ProjectsRepository {
  get(id: string): Promise<ProjectRecord | undefined>;
  /** Projects that are not in the Trash, the built-in Unfiled project first. */
  list(): Promise<ProjectRecord[]>;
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
}

export interface NewBoard {
  /** Defaults to the Unfiled project. */
  readonly projectId?: string;
  readonly folderId?: string | null;
  /** Defaults to "Untitled sketch". */
  readonly title?: string;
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
  /** Sets the title. A blank title becomes "Untitled sketch". */
  rename(id: string, title: string): Promise<BoardRecord>;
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

export interface DraftsRepository {
  get(boardId: string): Promise<DraftRecord | undefined>;
  /**
   * Saves a draft: the draft itself, any new files, and the board's search text, draft hash and
   * modified time, in one transaction (ARCHITECTURE §5.3). Either all of it is stored or none.
   */
  save(draft: DraftToSave): Promise<DraftRecord>;
}

export interface BlobsRepository {
  /** Stores a binary under the SHA-256 of its bytes, once, and returns that key. */
  put(blob: Blob, mimeType: string): Promise<string>;
  get(hash: string): Promise<BlobRecord | undefined>;
  /** The files stored under these keys. Unknown keys are left out. */
  getFiles(hashes: readonly string[]): Promise<StoredFile[]>;
  /** Which of these keys are stored. */
  existing(hashes: readonly string[]): Promise<Set<string>>;
}

export interface SettingsRepository {
  get<K extends keyof SettingsMap>(key: K): Promise<SettingsMap[K] | undefined>;
  set<K extends keyof SettingsMap>(key: K, value: SettingsMap[K]): Promise<void>;
}
