import type { FileToSave } from "./controller";

/** How long a handed-out file stays available to the browser's download. */
const KEEP_MS = 60_000;

/**
 * Hands a PDF to the user as a download. The file is made on this device and goes nowhere else
 * (PRV-1): the link points at the bytes in memory.
 */
export function saveFile({ bytes, fileName }: FileToSave): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), KEEP_MS);
}
