import type { ExportFiles } from "@/core/dataFormat";
import {
  ImportError,
  MANIFEST_FILE,
  MIRROR_BOOKKEEPING_FILE,
  MIRROR_TRASH_DIR,
  ROOT_DIR,
} from "@/core/dataFormat";
import { MAX_IMPORT_FILE_BYTES } from "@/core/limits";

/**
 * Reads a folder in the open format, such as a mirror folder, into memory for the importer
 * (EXP-3, STO-2). The folder picked can be the `Triya Board` folder itself or the folder that
 * holds it. The mirror's bookkeeping and its `_Trash` are left out.
 */

/** The parts of `FileSystemDirectoryHandle` reading needs. */
export interface ReadableDirectory {
  readonly kind: "directory";
  readonly name: string;
  values(): AsyncIterable<ReadableDirectory | ReadableFile>;
}

export interface ReadableFile {
  readonly kind: "file";
  readonly name: string;
  getFile(): Promise<Blob>;
}

const NOT_AN_EXPORT_FOLDER =
  "This folder holds no Triya Board export or mirror. Choose the “Triya Board” folder, or the folder it is in.";

async function children(dir: ReadableDirectory) {
  const found: (ReadableDirectory | ReadableFile)[] = [];
  for await (const entry of dir.values()) found.push(entry);
  return found;
}

export async function readFolder(picked: ReadableDirectory): Promise<ExportFiles> {
  const top = await children(picked);
  const inside = top.find(
    (entry): entry is ReadableDirectory => entry.kind === "directory" && entry.name === ROOT_DIR,
  );
  const holdsManifest = top.some((entry) => entry.kind === "file" && entry.name === MANIFEST_FILE);
  // The picked folder is the export's root when it holds `triya.json`, whatever it is called.
  const root = holdsManifest ? picked : inside;
  if (!root) throw new ImportError(NOT_AN_EXPORT_FOLDER);

  const files = new Map<string, Uint8Array>();
  let total = 0;
  const walk = async (dir: ReadableDirectory, path: string, depth: number) => {
    for (const entry of await children(dir)) {
      if (
        depth === 0 &&
        (entry.name === MIRROR_TRASH_DIR || entry.name === MIRROR_BOOKKEEPING_FILE)
      )
        continue;
      if (entry.name.startsWith(".")) continue;
      const entryPath = `${path}/${entry.name}`;
      if (entry.kind === "directory") {
        await walk(entry, entryPath, depth + 1);
      } else {
        const file = await entry.getFile();
        total += file.size;
        if (total > MAX_IMPORT_FILE_BYTES) {
          throw new ImportError("This folder is too large to import.");
        }
        files.set(entryPath, new Uint8Array(await file.arrayBuffer()));
      }
    }
  };
  await walk(root, ROOT_DIR, 0);
  return files;
}
