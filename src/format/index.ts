/**
 * The open format's reader and writer (EXP-1 … EXP-4, ARCHITECTURE §10). This module carries
 * the zip library, so it is always loaded on demand: never with the app shell or the editor.
 */
import type { ImportedExport } from "@/core/dataFormat";
import { readExport } from "@/core/dataFormat";
import type { ReadableDirectory } from "./readFolder";
import { readFolder } from "./readFolder";
import { readZip } from "./readZip";

export type { DirectoryHandleLike, DirectoryWriter } from "./directoryWriter";
export { createDirectoryWriter } from "./directoryWriter";
export type {
  ExportOptions,
  ExportOutcome,
  ExportSource,
  SourceFile,
  SourceScene,
} from "./exportTree";
export { storageSource, writeExport } from "./exportTree";
export type { ReadableDirectory } from "./readFolder";
export { readFolder } from "./readFolder";
export { readZip } from "./readZip";
export type { ByteSink, TreeWriter } from "./writer";
export { createMemoryWriter, createZipWriter } from "./writer";

/**
 * Reads a Triya Board zip and checks all of it (EXP-3). Throws `ImportError` with a message for
 * the user when it is not one, is damaged, or comes from a newer format.
 */
export function readExportZip(bytes: Uint8Array): ImportedExport {
  return readExport(readZip(bytes));
}

/**
 * Reads a folder in the open format, such as a mirror folder (STO-2), and checks all of it as an
 * import of a zip is checked (EXP-3).
 */
export async function readExportFolder(folder: ReadableDirectory): Promise<ImportedExport> {
  return readExport(await readFolder(folder));
}
