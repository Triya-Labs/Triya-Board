import type { BackupRecord } from "./backup";
import type { MirrorLink, MirrorStatusRecord } from "./mirror";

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
 * One issued revision of a board (REV-1, REV-4, ARCHITECTURE §5.2). Everything but the
 * description is written once, at issue, and never changed (REV-5).
 */
export interface RevisionRecord {
  readonly id: string;
  readonly boardId: string;
  /** The revision's place in the board's sequence, from 1. A later revision has a higher one. */
  readonly seq: number;
  readonly label: string;
  /**
   * The date of issue as the user gave it, `YYYY-MM-DD`. A calendar date, not a moment: it does
   * not shift with the time zone the board is opened in.
   */
  readonly date: string;
  /** The one thing that can be corrected after issue (REV-5). */
  readonly description: string;
  /**
   * Key in the blob store of the frozen board: a standard `.excalidraw` document that holds
   * every element, scratch space included, and no image data (that is under `fileIds`).
   */
  readonly sceneBlob: string;
  /** Key in the blob store of the PDF generated at issue. Never regenerated. */
  readonly pdfBlob: string;
  /** Ids of the images the frozen board uses. Each is a key in the blob store. */
  readonly fileIds: readonly string[];
  /** Which engine made the PDF: `raster-1` from Phase 5, `vector-1` from Phase 6. */
  readonly pdfEngine: string;
  /** The file name the PDF was given at issue, from number, revision and title (OUT-3). */
  readonly pdfFileName: string;
  /**
   * The draft hash of the frozen content. While this revision is the board's latest it is the
   * board's `issuedHash`; it is kept here so that withdrawing a later revision can fall back
   * to it (REV-6, REV-9).
   */
  readonly contentHash: string;
  /** When the revision was stored. */
  readonly issuedAt: number;
  /** When the revision was withdrawn to the Trash, or null (REV-6). */
  readonly trashedAt: number | null;
}

/**
 * What a Trash entry can stand for (TRASH-1). `draft` and `revision` are replaced drafts and
 * withdrawn revisions (Phase 5); `libraryItem` arrives with the library (Phase 11).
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
  /**
   * For a `draft` entry: the draft that was replaced (REV-8). A board has one draft, so the
   * replaced one has no place of its own and is kept here, whole. Its images stay in the blob
   * store for as long as this entry exists.
   */
  readonly draft?: TrashedDraft;
}

export interface TrashMembers {
  readonly projectIds: readonly string[];
  readonly folderIds: readonly string[];
  readonly boardIds: readonly string[];
  /** The withdrawn revision of a `revision` entry (REV-6). Absent on other entries. */
  readonly revisionIds?: readonly string[];
  /** The deleted item of a `libraryItem` entry (LIB-2). Absent on other entries. */
  readonly libraryItemIds?: readonly string[];
}

/**
 * An item of the personal library (LIB-2, ARCHITECTURE §5.2). There is one library per device,
 * shared by every board. The starter items (LIB-1) are bundled with the app and never stored.
 */
export interface LibraryItemRecord {
  /** The item's id, kept from the file it came from: imports merge by it. */
  readonly id: string;
  readonly name: string;
  /** Excalidraw elements, as the item was added. */
  readonly elements: readonly StoredElement[];
  /** The pictures the elements show, keys in the blob store. */
  readonly fileIds: readonly string[];
  readonly createdAt: number;
  readonly updatedAt: number;
  /** When the item was deleted to the Trash, or null. */
  readonly trashedAt: number | null;
}

/**
 * A small picture of a board (UI-19, ARCHITECTURE §5.2): a cache made on this device after saves.
 * It is never exported, mirrored, backed up or searched, and counts as nobody's work. It goes when
 * its board leaves the Trash for good.
 */
export interface ThumbnailRecord {
  readonly boardId: string;
  /** The picture: WebP, or PNG where the browser cannot write WebP (D-021: no `Blob`). */
  readonly bytes: ArrayBuffer;
  readonly mimeType: string;
  /** The board's `draftHash` when the picture was made: a different one means it is stale. */
  readonly draftHash: string;
  /** In pixels. */
  readonly width: number;
  readonly height: number;
  readonly madeAt: number;
}

/** A draft that was replaced by a restored revision, as the Trash keeps it (REV-8). */
export interface TrashedDraft extends DraftRecord {
  /** The board's `draftHash` and `searchText` for this draft, put back with it. */
  readonly draftHash: string;
  readonly searchText: string;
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
  /** The screen theme chosen last (CAN-3); "system" follows the operating system (UI-18). */
  readonly theme: "light" | "dark" | "system";
  /** How Home shows its boards (UI-18): cards or the register, their order, the pane width. */
  readonly homeView: {
    readonly view: string;
    readonly sort: { readonly key: string; readonly descending: boolean };
    readonly paneWidth: number;
  };
  /** Projects and folders the user has folded shut in the project tree (HOME-1). */
  readonly collapsedTreeNodes: readonly string[];
  /** How the Explorer orders boards and folders (TREE-1): "name", "number" or "changed". */
  readonly explorerSort: string;
  /** The paper chosen for the sheet placed last, offered again for the next one (SHT-2). */
  readonly lastSheet: { readonly size: string; readonly orientation: string };
  /**
   * The name shown as "Drawn by" on title strips (TTL-3). It never leaves this device. Not set
   * at all means the question has not been asked yet; null means it was asked and no name was
   * given.
   */
  readonly authorName: string | null;
  /** How the PDF insert dialog put pages on the board last time, offered again (IN-4). */
  readonly lastInsertMode: "reference" | "background";
  /** Whether the canvas shows its grid and new shapes snap to it, on every board (ANN-2). */
  readonly gridMode: boolean;
  /** Whether shapes snap to other shapes while they are drawn and moved (ANN-2). */
  readonly snapMode: boolean;
  /** Set once the first-use cue on a blank board was dismissed on this device (UI-10). */
  readonly firstUseCueDismissed: boolean;
  /** The dock's tab shown last and whether it is pinned open (UI-11). */
  readonly dock: { readonly tab: string; readonly pinned: boolean };
  /** When work was last backed up, and since when it has changes that are not (STO-3). */
  readonly backup: BackupRecord;
  /** The folder the mirror writes to, or null once it was unlinked (STO-2). */
  readonly mirror: MirrorLink | null;
  /** What the window that writes the mirror last found: when it wrote, what went wrong. */
  readonly mirrorStatus: MirrorStatusRecord | null;
}

export interface SettingRecord {
  readonly key: string;
  readonly value: unknown;
}
