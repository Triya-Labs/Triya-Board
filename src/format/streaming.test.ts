import { describe, expect, it } from "vitest";
import type { ExportInput } from "@/core/dataFormat";
import type { BoardRecord, ProjectRecord, RevisionRecord } from "@/core/model";
import { UNFILED_PROJECT_ID } from "@/core/model";
import type { ExportSource } from "./exportTree";
import { writeExport } from "./exportTree";
import { createZipWriter } from "./writer";

/**
 * Export streams (EXP-2, phase 8 "done when"): a 300 MB export goes through the zip writer while
 * what the process holds stays under a fixed ceiling. Were the zip gathered in memory, it alone
 * would be more than the ceiling.
 */

const BOARDS = 150;
/**
 * Each board has a revision whose PDF is this size, 300 MB in all, and a picture on its draft
 * and on its frozen board. PDFs are stored in the zip as they are, pictures are deflated.
 */
const PDF_BYTES = 2 * 1024 * 1024;
const PICTURE_BYTES = 256 * 1024;
const MB = 1024 * 1024;
/** What the export may add to what the process held before it began. */
const CEILING_BYTES = 160 * MB;

/** Noise, so the pictures do not compress. Longer than deflate's 32 kB window. */
const NOISE = (() => {
  const bytes = new Uint8Array(96 * 1024);
  let state = 12345;
  for (let index = 0; index < bytes.length; index += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    bytes[index] = state >>> 24;
  }
  return bytes;
})();

/** A board's picture or PDF, made when it is asked for and not kept. */
function noise(seed: number, size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  for (let offset = 0; offset < bytes.length; offset += NOISE.length) {
    bytes.set(NOISE.subarray(0, Math.min(NOISE.length, bytes.length - offset)), offset);
  }
  bytes[0] = seed & 255;
  return bytes;
}

function syntheticSource(): ExportSource {
  const revisions = new Map<string, RevisionRecord[]>();
  const time = Date.UTC(2026, 11, 1);
  const project: ProjectRecord = {
    id: UNFILED_PROJECT_ID,
    name: "Unfiled",
    numberPrefix: "",
    revisionScheme: "letters",
    defaultStripVariant: "minimal",
    createdAt: time,
    updatedAt: time,
    trashedAt: null,
  };
  const boards: BoardRecord[] = Array.from({ length: BOARDS }, (_, index) => ({
    id: `b${index}`,
    projectId: UNFILED_PROJECT_ID,
    folderId: null,
    title: `Board ${index}`,
    number: null,
    stripVariant: null,
    searchText: "",
    draftHash: "",
    issuedHash: null,
    lastOpenedAt: time,
    createdAt: time,
    updatedAt: time,
    trashedAt: null,
  }));
  for (const board of boards) {
    revisions.set(board.id, [
      {
        id: `r-${board.id}`,
        boardId: board.id,
        seq: 1,
        label: "A",
        date: "2026-12-01",
        description: "",
        sceneBlob: "",
        pdfBlob: "",
        fileIds: [`f-${board.id}`],
        pdfEngine: "vector-1",
        pdfFileName: "x.pdf",
        contentHash: "",
        issuedAt: time,
        trashedAt: null,
      },
    ]);
  }
  const scene = (boardId: string) => ({
    elements: [{ id: `i-${boardId}`, type: "image", fileId: `f-${boardId}`, status: "saved" }],
    appState: {},
    fileIds: [`f-${boardId}`],
  });
  return {
    async records(): Promise<ExportInput> {
      return { projects: [project], folders: [], boards, revisions };
    },
    async draft(boardId) {
      return scene(boardId);
    },
    async revisionScene(revisionId) {
      return scene(revisionId.slice(2));
    },
    async revisionPdf(revisionId) {
      return noise(Number(revisionId.replace(/\D/g, "")), PDF_BYTES);
    },
    async files(ids) {
      return ids.map((id) => ({
        id,
        mimeType: "image/png",
        bytes: noise(Number(id.replace(/\D/g, "")), PICTURE_BYTES),
        createdAt: time,
      }));
    },
  };
}

const held = () => {
  const usage = process.memoryUsage();
  return usage.heapUsed + usage.arrayBuffers;
};

describe("a large export streams (EXP-2)", () => {
  it("writes 300 MB of PDFs and pictures while holding less than a fixed ceiling", {
    timeout: 120_000,
  }, async () => {
    const gc = (globalThis as { gc?: () => void }).gc;
    gc?.();
    const baseline = held();
    let peak = 0;
    let written = 0;
    let writes = 0;
    const writer = createZipWriter({
      async write(chunk) {
        written += chunk.length;
        writes += 1;
        // Looked at now and then: the chunk is dropped here, as a file on disk would take it.
        if (writes % 16 === 0) {
          gc?.();
          peak = Math.max(peak, held() - baseline);
        }
      },
      async close() {},
    });

    const outcome = await writeExport(syntheticSource(), { kind: "all" }, writer, {
      appVersion: "test",
    });

    expect(outcome.boards).toBe(BOARDS);
    expect(outcome.revisions).toBe(BOARDS);
    expect(written).toBeGreaterThan(BOARDS * PDF_BYTES);
    expect(peak).toBeGreaterThan(0);
    expect(peak, `held ${Math.round(peak / MB)} MB on top of the start`).toBeLessThan(
      CEILING_BYTES,
    );
  });
});
