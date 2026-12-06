import type { DirectoryHandleLike, FileHandleLike, WritableLike } from "@/format/directoryWriter";
import type { ReadableDirectory, ReadableFile } from "@/format/readFolder";

/**
 * A folder held in memory with the interface of the File System Access API, for the mirror's
 * unit tests. It can be case-insensitive, as folders on Windows and macOS are, keeps a log of
 * every write and removal, and can be told to fail a write.
 */

export interface MemoryFolderOptions {
  readonly caseInsensitive?: boolean;
  /** Every file written (`write:path`) and entry removed (`remove:path`), in order. */
  readonly log?: string[];
  /** A write to a path for which this answers true fails, and leaves the file as it was. */
  failWrite?: (path: string) => boolean;
}

const named = (name: string, message: string) => Object.assign(new Error(message), { name });

let clock = 0;

export class MemoryFile implements FileHandleLike, ReadableFile {
  readonly kind = "file";
  bytes = new Uint8Array(0);
  /** Goes up with every write, as a file's modification time does. */
  modified = 0;

  constructor(
    readonly name: string,
    private readonly path: string,
    private readonly options: MemoryFolderOptions,
  ) {}

  async getFile(): Promise<Blob> {
    return new Blob([this.bytes]);
  }

  async createWritable(): Promise<WritableLike> {
    const parts: Uint8Array[] = [];
    return {
      write: async (data) => void parts.push(new Uint8Array(data)),
      close: async () => {
        if (this.options.failWrite?.(this.path)) {
          throw named("InvalidStateError", `Writing ${this.path} failed`);
        }
        const size = parts.reduce((sum, part) => sum + part.length, 0);
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const part of parts) {
          bytes.set(part, offset);
          offset += part.length;
        }
        this.bytes = bytes;
        this.modified = ++clock;
        this.options.log?.push(`write:${this.path}`);
      },
      abort: async () => undefined,
    };
  }
}

export class MemoryFolder implements DirectoryHandleLike, ReadableDirectory {
  readonly kind = "directory";
  readonly entries = new Map<string, MemoryFolder | MemoryFile>();

  constructor(
    readonly name: string,
    readonly options: MemoryFolderOptions = {},
    private readonly path = "",
  ) {}

  private key(name: string) {
    return this.options.caseInsensitive ? name.toLowerCase() : name;
  }

  private child(name: string) {
    return this.path === "" ? name : `${this.path}/${name}`;
  }

  async getDirectoryHandle(name: string, options: { create?: boolean } = {}) {
    const found = this.entries.get(this.key(name));
    if (found instanceof MemoryFolder) return found;
    if (found) throw named("TypeMismatchError", `${name} is a file`);
    if (!options.create) throw named("NotFoundError", `${this.child(name)} is not there`);
    const made = new MemoryFolder(name, this.options, this.child(name));
    this.entries.set(this.key(name), made);
    return made;
  }

  async getFileHandle(name: string, options: { create?: boolean } = {}) {
    const found = this.entries.get(this.key(name));
    if (found instanceof MemoryFile) return found;
    if (found) throw named("TypeMismatchError", `${name} is a folder`);
    if (!options.create) throw named("NotFoundError", `${this.child(name)} is not there`);
    const made = new MemoryFile(name, this.child(name), this.options);
    this.entries.set(this.key(name), made);
    return made;
  }

  async removeEntry(name: string, options: { recursive?: boolean } = {}) {
    const found = this.entries.get(this.key(name));
    if (!found) throw named("NotFoundError", `${this.child(name)} is not there`);
    if (found instanceof MemoryFolder && found.entries.size > 0 && !options.recursive) {
      throw named("InvalidModificationError", `${this.child(name)} is not empty`);
    }
    this.entries.delete(this.key(name));
    this.options.log?.push(`remove:${this.child(name)}`);
  }

  async *values(): AsyncIterable<MemoryFolder | MemoryFile> {
    for (const entry of this.entries.values()) yield entry;
  }
}

/** Everything under a folder: files with their bytes, and every folder, by path. */
export function contents(folder: MemoryFolder, prefix = "") {
  const files = new Map<string, MemoryFile>();
  const dirs: string[] = [];
  const walk = (dir: MemoryFolder, path: string) => {
    for (const entry of dir.entries.values()) {
      const entryPath = path === "" ? entry.name : `${path}/${entry.name}`;
      if (entry instanceof MemoryFolder) {
        dirs.push(entryPath);
        walk(entry, entryPath);
      } else {
        files.set(entryPath, entry);
      }
    }
  };
  walk(folder, prefix);
  return { files, dirs: dirs.sort() };
}
