import { ROOT_DIR } from "@/core/dataFormat";
import type { TreeWriter } from "./writer";

/**
 * The directory back end of the export writer (ARCHITECTURE §10.2, §10.3): writes the open
 * format into a real folder through the File System Access API. The folder mirror uses it, on
 * a folder the user linked (Chrome, Edge) or, in tests, on the browser's private file system,
 * which has the same interface.
 *
 * It only ever works inside `Triya Board/` of the folder it is given: a path that does not start
 * there is refused, so nothing else in the user's folder can be touched.
 */

/** The parts of `FileSystemDirectoryHandle` this needs. */
export interface DirectoryHandleLike {
  readonly kind: "directory";
  readonly name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandleLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
}

export interface FileHandleLike {
  readonly kind: "file";
  readonly name: string;
  getFile(): Promise<Blob>;
  createWritable(): Promise<WritableLike>;
}

export interface WritableLike {
  write(data: Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

/** The writer, and what the mirror needs beyond writing. */
export interface DirectoryWriter extends TreeWriter {
  /** A file's bytes, or null when it is not there. */
  readFile(path: string): Promise<Uint8Array<ArrayBuffer> | null>;
  /** Removes a file. One that is not there is no error. */
  removeFile(path: string): Promise<void>;
  /**
   * Removes a folder if it is empty, and says whether it is gone now (removed, or not there).
   * A folder is never removed with what is in it: one that is not empty stays, and so does a
   * file of that name.
   */
  removeEmptyDir(path: string): Promise<boolean>;
}

export class OutsideMirrorError extends Error {
  constructor(path: string) {
    super(`“${path}” is outside the ${ROOT_DIR} folder`);
    this.name = "OutsideMirrorError";
  }
}

const encoder = new TextEncoder();

function partsOf(path: string): string[] {
  const parts = path.split("/");
  if (parts[0] !== ROOT_DIR || parts.some((part) => part === "" || part === "." || part === ".."))
    throw new OutsideMirrorError(path);
  return parts;
}

/** The browser's "not there" (a `DOMException` named `NotFoundError`). */
export const isNotFound = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  (error as { readonly name?: unknown }).name === "NotFoundError";

export function createDirectoryWriter(root: DirectoryHandleLike): DirectoryWriter {
  /** Folders already opened, by path: a run touches the same few again and again. */
  const opened = new Map<string, Promise<DirectoryHandleLike>>();

  const dir = (parts: readonly string[], create: boolean): Promise<DirectoryHandleLike> => {
    if (parts.length === 0) return Promise.resolve(root);
    const path = parts.join("/");
    const cached = opened.get(path);
    if (cached) return cached;
    const opening = dir(parts.slice(0, -1), create).then((parent) =>
      parent.getDirectoryHandle(parts[parts.length - 1] ?? "", { create }),
    );
    opened.set(path, opening);
    // A folder that could not be opened is asked for again next time.
    opening.catch(() => {
      if (opened.get(path) === opening) opened.delete(path);
    });
    return opening;
  };

  /** Forgets opened folders at and below a path, after it was removed. */
  const forget = (path: string) => {
    for (const key of [...opened.keys()]) {
      if (key === path || key.startsWith(`${path}/`)) opened.delete(key);
    }
  };

  return {
    async mkdir(path) {
      await dir(partsOf(path), true);
    },

    async writeFile(path, data) {
      const parts = partsOf(path);
      const parent = await dir(parts.slice(0, -1), true);
      const name = parts[parts.length - 1] ?? "";
      let created = false;
      const handle = await parent.getFileHandle(name).catch(async (error: unknown) => {
        if (!isNotFound(error)) throw error;
        created = true;
        return parent.getFileHandle(name, { create: true });
      });
      const bytes = typeof data === "string" ? encoder.encode(data) : data;
      // The browser writes to a copy and puts it in place on close: a write that fails half-way
      // leaves the file that was there before, whole.
      try {
        const writable = await handle.createWritable();
        try {
          await writable.write(bytes as Uint8Array<ArrayBuffer>);
          await writable.close();
        } catch (error) {
          await writable.abort().catch(() => undefined);
          throw error;
        }
      } catch (error) {
        // A file that was made for this write and is still empty goes again.
        if (created) await parent.removeEntry(name).catch(() => undefined);
        throw error;
      }
    },

    async close() {
      opened.clear();
    },

    async readFile(path) {
      const parts = partsOf(path);
      try {
        const parent = await dir(parts.slice(0, -1), false);
        const handle = await parent.getFileHandle(parts[parts.length - 1] ?? "");
        return new Uint8Array(await (await handle.getFile()).arrayBuffer());
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    async removeFile(path) {
      const parts = partsOf(path);
      if (parts.length < 2) throw new OutsideMirrorError(path);
      try {
        const parent = await dir(parts.slice(0, -1), false);
        await parent.removeEntry(parts[parts.length - 1] ?? "");
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    },

    async removeEmptyDir(path) {
      const parts = partsOf(path);
      if (parts.length < 2) return false;
      try {
        const parent = await dir(parts.slice(0, -1), false);
        const name = parts[parts.length - 1] ?? "";
        // A file of that name is not a folder, and is left alone.
        await parent.getDirectoryHandle(name);
        await parent.removeEntry(name);
        forget(path);
        return true;
      } catch (error) {
        if (isNotFound(error)) {
          forget(path);
          return true;
        }
        // Not empty, or not a folder: it stays as it is.
        return false;
      }
    },
  };
}
