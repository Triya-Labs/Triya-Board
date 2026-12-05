/**
 * The records Triya Board keeps in browser storage (ARCHITECTURE §5.2). These types describe
 * format generation 1. A change that rewrites existing records needs a new generation (§5.5);
 * a new optional field does not.
 *
 * All times are milliseconds since the Unix epoch.
 */

/** The fixed id of the built-in project that holds boards filed nowhere else (ORG-4). */
export const UNFILED_PROJECT_ID = "unfiled";

/** The title a board has until the user names it (DOC-1). */
export const DEFAULT_BOARD_TITLE = "Untitled sketch";

/** How a project labels its revisions (REV-3). */
export type RevisionScheme = "letters" | "numbers" | "p-numbers" | "custom";

/** Which title strip a sheet gets (TTL-1). */
export type StripVariant = "none" | "minimal" | "minimal-with-revisions";

export interface ProjectRecord {
  readonly id: string;
  readonly name: string;
  /** Prefix for document numbers. Empty for none (DOC-2). */
  readonly numberPrefix: string;
  readonly revisionScheme: RevisionScheme;
  /** The labels of the "custom" scheme, in order. Absent for the other schemes (REV-3). */
  readonly customRevisionLabels?: readonly string[];
  readonly defaultStripVariant: StripVariant;
  readonly createdAt: number;
  readonly updatedAt: number;
  /** When the project was moved to the Trash, or null. */
  readonly trashedAt: number | null;
}

export interface FolderRecord {
  readonly id: string;
  readonly projectId: string;
  /** The folder this one sits in, or null at the root of the project. */
  readonly parentId: string | null;
  readonly name: string;
  /** Orders folders among their siblings. */
  readonly sortKey: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly trashedAt: number | null;
}

export interface BoardRecord {
  readonly id: string;
  readonly projectId: string;
  /** The folder the board sits in, or null at the root of the project. */
  readonly folderId: string | null;
  readonly title: string;
  /** Document number, or null when the board has none (DOC-1). */
  readonly number: string | null;
  /** Null means "use the project's default". */
  readonly stripVariant: StripVariant | null;
  /** Lower-cased text written on the canvas, refreshed on every save (SRCH-1). */
  readonly searchText: string;
  /** Hash of the live draft's user content (ARCHITECTURE §5.3). */
  readonly draftHash: string;
  /** `draftHash` as it was when the latest revision was issued, or null if none was (REV-9). */
  readonly issuedHash: string | null;
  readonly lastOpenedAt: number;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly trashedAt: number | null;
}

/**
 * The live draft of a board. `elements` are Excalidraw elements exactly as the canvas holds them,
 * without deleted ones; image data is not in here but in the blob store, under `fileIds`.
 */
export interface DraftRecord {
  readonly boardId: string;
  readonly elements: readonly StoredElement[];
  readonly appState: PersistedAppState;
  /** Ids of the files (images) the elements refer to. Each is a key in the blob store. */
  readonly fileIds: readonly string[];
  readonly savedAt: number;
}

/** An Excalidraw element as stored. Only the fields Triya Board itself reads are typed. */
export interface StoredElement {
  readonly id: string;
  readonly type: string;
  readonly [key: string]: unknown;
}

/**
 * The part of Excalidraw's app state that is saved with a draft. Everything else (selection,
 * open menus, the active tool) is session state and is deliberately not kept.
 */
export interface PersistedAppState {
  readonly viewBackgroundColor?: string;
  readonly gridModeEnabled?: boolean;
  readonly gridSize?: number;
  readonly gridStep?: number;
  readonly scrollX?: number;
  readonly scrollY?: number;
  readonly zoom?: { readonly value: number };
  readonly currentItemStrokeColor?: string;
  readonly currentItemBackgroundColor?: string;
  readonly currentItemFillStyle?: string;
  readonly currentItemStrokeWidth?: number;
  readonly currentItemStrokeStyle?: string;
  readonly currentItemRoughness?: number;
  readonly currentItemOpacity?: number;
  readonly currentItemFontFamily?: number;
  readonly currentItemFontSize?: number;
  readonly currentItemTextAlign?: string;
  readonly currentItemStartArrowhead?: string | null;
  readonly currentItemEndArrowhead?: string | null;
  readonly currentItemRoundness?: string;
  readonly currentItemArrowType?: string;
}

/**
 * What a Trash entry can stand for (TRASH-1). `draft` and `revision` arrive with revisions
 * (Phase 5) and `libraryItem` with the library (Phase 11).
 */
export type TrashKind = "project" | "folder" | "board" | "draft" | "revision" | "libraryItem";

/** Where a deleted item was, so that it can be put back (ARCHITECTURE §7.5). */
export interface TrashOrigin {
  readonly projectId: string;
  /** The folder it sat in, or null at the root of the project. Null for a project. */
  readonly parentId: string | null;
  /** The place in words, for the Trash screen: "Pump Station / Sketches". */
  readonly path: string;
}

/**
 * One deletion. Deleting a folder or a project is one entry that names everything that went
 * with it, so the whole subtree is restored, or removed for good, as a unit.
 */
export interface TrashRecord {
  readonly id: string;
  /** A `TrashKind`. Kept open: an entry written by a newer version is shown, not understood. */
  readonly kind: string;
  /** The id of the deleted item itself. */
  readonly targetId: string;
  /** What the item was called when it was deleted. */
  readonly label: string;
  readonly origin: TrashOrigin;
  /** Every record that went to the Trash with this entry, the item itself included. */
  readonly members: TrashMembers;
  readonly trashedAt: number;
  /** When the entry is removed for good unless it is restored first. */
  readonly expiresAt: number;
}

export interface TrashMembers {
  readonly projectIds: readonly string[];
  readonly folderIds: readonly string[];
  readonly boardIds: readonly string[];
}

/**
 * A binary stored once, under a key derived from its content (IN-5).
 *
 * The bytes are kept as an ArrayBuffer, not as a Blob: WebKit cannot put a Blob or File into
 * IndexedDB in a private window, and fails the whole write (DECISIONS D-021).
 */
export interface BlobRecord {
  /**
   * The key. For an image added on the canvas this is the SHA-256 of the file the user chose,
   * which is also its Excalidraw file id.
   */
  readonly hash: string;
  readonly bytes: ArrayBuffer;
  readonly mimeType: string;
  readonly size: number;
  readonly createdAt: number;
}

/** A file (image) as the canvas and the blob store exchange it. */
export interface StoredFile {
  readonly id: string;
  readonly blob: Blob;
  readonly mimeType: string;
}

/** Small values the app remembers on this device (ARCHITECTURE §5.2, `settings` table). */
export interface SettingsMap {
  /** Set once the very first launch has opened its blank board (HOME-3). */
  readonly firstRunDone: boolean;
  /** The drawing style used last, applied to the next new board (CAN-2). */
  readonly lastStyle: "clean" | "hand-drawn";
  /** The screen theme chosen last (CAN-3). */
  readonly theme: "light" | "dark";
  /** Projects and folders the user has folded shut in the project tree (HOME-1). */
  readonly collapsedTreeNodes: readonly string[];
  /** The paper chosen for the sheet placed last, offered again for the next one (SHT-2). */
  readonly lastSheet: { readonly size: string; readonly orientation: string };
  /**
   * The name shown as "Drawn by" on title strips (TTL-3). It never leaves this device. Not set
   * at all means the question has not been asked yet; null means it was asked and no name was
   * given.
   */
  readonly authorName: string | null;
}

export interface SettingRecord {
  readonly key: string;
  readonly value: unknown;
}
