import { Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { EXPORT_FEED_BYTES } from "@/core/limits";

/**
 * The writer interface the export walks the tree through (ARCHITECTURE §10.2). Phase 8 has the
 * zip back end; the folder mirror of Phase 9 adds a directory back end behind the same three
 * calls.
 *
 * Paths use `/` between their parts and never start with one.
 */
export interface TreeWriter {
  mkdir(path: string): Promise<void>;
  writeFile(path: string, data: string | Uint8Array): Promise<void>;
  /** Finishes the output. Nothing can be written afterwards. */
  close(): Promise<void>;
}

/** Where the bytes of a zip go, as they are made. */
export interface ByteSink {
  write(chunk: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

const encoder = new TextEncoder();

/** Files that are already compressed are stored as they are; the rest is deflated. */
const STORED = /\.(pdf|png|jpe?g|gif|webp|zip)$/i;

/**
 * A zip back end that streams (fflate's `Zip`, on the main thread: its worker variant would need
 * a `blob:` script). Each file is fed in pieces and the zip's output is handed to the sink
 * before the next piece goes in, so no more than about one piece and one file's compressed
 * output are held at a time.
 */
export function createZipWriter(sink: ByteSink, options: { readonly mtime?: number } = {}) {
  const pending: Uint8Array[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, chunk) => {
    if (error) failure = error;
    else pending.push(chunk);
  });
  const drain = async () => {
    if (failure) throw failure;
    while (pending.length > 0) {
      const chunk = pending.shift();
      if (chunk) await sink.write(chunk);
    }
  };
  // Zip dates start in 1980; a clock that says otherwise is not believed.
  const mtime = Math.max(options.mtime ?? Date.now(), Date.UTC(1980, 0, 2));

  const add = async (path: string, bytes: Uint8Array, compress: boolean) => {
    const entry = compress ? new ZipDeflate(path, { level: 6 }) : new ZipPassThrough(path);
    entry.mtime = mtime;
    zip.add(entry);
    if (bytes.length === 0) {
      entry.push(new Uint8Array(0), true);
      await drain();
      return;
    }
    for (let start = 0; start < bytes.length; start += EXPORT_FEED_BYTES) {
      const end = Math.min(start + EXPORT_FEED_BYTES, bytes.length);
      entry.push(bytes.subarray(start, end), end === bytes.length);
      await drain();
    }
  };

  const writer: TreeWriter = {
    async mkdir(path) {
      await add(`${path}/`, new Uint8Array(0), false);
    },
    async writeFile(path, data) {
      const bytes = typeof data === "string" ? encoder.encode(data) : data;
      await add(path, bytes, !STORED.test(path));
    },
    async close() {
      zip.end();
      await drain();
      await sink.close();
    },
  };
  return writer;
}

/** A writer that keeps everything in memory. For tests, and for reading an export back. */
export function createMemoryWriter() {
  const files = new Map<string, Uint8Array>();
  const dirs: string[] = [];
  const writer: TreeWriter = {
    async mkdir(path) {
      dirs.push(path);
    },
    async writeFile(path, data) {
      files.set(path, typeof data === "string" ? encoder.encode(data) : data);
    },
    async close() {},
  };
  return { writer, files, dirs };
}
