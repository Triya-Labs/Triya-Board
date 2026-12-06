import { unzipSync } from "fflate";
import type { ExportFiles } from "@/core/dataFormat";
import { ImportError } from "@/core/dataFormat";

/**
 * The entries of a zip, by path, without its folder entries. Throws `ImportError` for bytes that
 * are not a zip.
 */
export function readZip(bytes: Uint8Array): ExportFiles {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new ImportError(
      "This file is not a zip, or it is damaged. Choose a zip made with “Back up everything” or “Export as zip”.",
    );
  }
  return new Map(Object.entries(entries).filter(([path]) => !path.endsWith("/")));
}
