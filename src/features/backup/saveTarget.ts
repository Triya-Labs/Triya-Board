import { EXPORT_DOWNLOAD_GATHER_BYTES } from "@/core/limits";
import type { ByteSink } from "@/format";
import { isIpad } from "@/ui/device";

/**
 * Where an export's zip goes (EXP-2): a file the user picks with the File System Access save
 * picker where the browser has one (Chrome, Edge), written as it is made; otherwise a download
 * (Safari, Firefox), gathered into a Blob that the browser can keep on disk. Nothing leaves the
 * device (PRV-1).
 */
export interface SaveTarget {
  readonly sink: ByteSink;
  /** Where the file went, in words for the user, once it is closed. */
  readonly where: string;
  /** Gives up on a file that was not finished. */
  abort(): Promise<void>;
}

interface PickerHandle {
  readonly name: string;
  createWritable(): Promise<{
    write(data: Uint8Array): Promise<void>;
    close(): Promise<void>;
    abort(): Promise<void>;
  }>;
}

type SavePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<PickerHandle>;

/** How long a downloaded file stays available to the browser's download. */
const KEEP_MS = 60_000;

function downloadTarget(fileName: string): SaveTarget {
  let gathered: Blob | null = null;
  let parts: BlobPart[] = [];
  let pendingBytes = 0;
  const gather = () => {
    gathered = new Blob(gathered ? [gathered, ...parts] : parts, { type: "application/zip" });
    parts = [];
    pendingBytes = 0;
  };
  return {
    sink: {
      async write(chunk) {
        parts.push(chunk as Uint8Array<ArrayBuffer>);
        pendingBytes += chunk.length;
        // Handed to the browser now and then, so the page itself never holds the whole zip.
        if (pendingBytes >= EXPORT_DOWNLOAD_GATHER_BYTES) gather();
      },
      async close() {
        gather();
        const url = URL.createObjectURL(gathered as Blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.hidden = true;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), KEEP_MS);
      },
    },
    where: isIpad()
      ? `It was downloaded as “${fileName}”: in the Files app, under Downloads.`
      : `It was downloaded as “${fileName}” to your downloads.`,
    async abort() {
      parts = [];
      gathered = null;
    },
  };
}

/**
 * Asks where the zip should go. Call it straight from a tap or click: the save picker needs
 * the gesture. Resolves to null when the user cancels the picker.
 */
export function chooseSaveTarget(fileName: string): Promise<SaveTarget | null> {
  const picker = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (!picker) return Promise.resolve(downloadTarget(fileName));
  return picker({
    suggestedName: fileName,
    types: [{ description: "Zip archive", accept: { "application/zip": [".zip"] } }],
  }).then(
    async (handle) => {
      const writable = await handle.createWritable();
      return {
        sink: { write: (chunk) => writable.write(chunk), close: () => writable.close() },
        where: `It was saved as “${handle.name}”.`,
        abort: () => writable.abort(),
      };
    },
    (error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") return null;
      throw error;
    },
  );
}
