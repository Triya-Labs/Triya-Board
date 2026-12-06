/**
 * The open format's reader and writer (EXP-1 … EXP-4, ARCHITECTURE §10). This module carries
 * the zip library, so it is always loaded on demand: never with the app shell or the editor.
 */
import type { ImportedExport } from "@/core/dataFormat";
import { readExport } from "@/core/dataFormat";
import { readZip } from "./readZip";

export type {
  ExportOptions,
  ExportOutcome,
  ExportSource,
  SourceFile,
  SourceScene,
} from "./exportTree";
export { storageSource, writeExport } from "./exportTree";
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
