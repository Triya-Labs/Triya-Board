import type { BlobRecord, StoredFile } from "@/core/model";

/** Reads the bytes out of a file. Async, so it must happen before a transaction starts. */
export async function blobRecord(file: StoredFile, time: number): Promise<BlobRecord> {
  const bytes = await file.blob.arrayBuffer();
  return {
    hash: file.id,
    bytes,
    mimeType: file.mimeType,
    size: bytes.byteLength,
    createdAt: time,
  };
}

/** Bytes that are already in memory, as a record under the key their content gives them. */
export function bytesRecord(
  hash: string,
  bytes: ArrayBuffer,
  mimeType: string,
  time: number,
): BlobRecord {
  return { hash, bytes, mimeType, size: bytes.byteLength, createdAt: time };
}

export function storedFile(record: BlobRecord): StoredFile {
  return {
    id: record.hash,
    blob: new Blob([record.bytes], { type: record.mimeType }),
    mimeType: record.mimeType,
  };
}
