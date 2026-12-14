/**
 * Revisions (REV-1 … REV-10): issuing a board with a preview of its PDF, the revision list and
 * its actions, the draft banner, PDF export, and an issued revision opened read-only. The editor
 * loads this once the canvas is up; it is not part of the app's start (PERF-1).
 */
import { showNotice } from "@/ui/noticeStore";
import type { RevisionsController, RevisionsControllerOptions } from "./controller";
import { createRevisionsController } from "./controller";
import { exposePdfToTests } from "./pdfTestHook";
import { saveFile } from "./saveFile";

export type {
  CasualExportChoice,
  CasualExportOffer,
  FileToSave,
  IssueDetails,
  OutsideElement,
  PreparedPdf,
  RevisionsController,
  RevisionsControllerOptions,
  RevisionsState,
} from "./controller";
export { RevisionScreen } from "./RevisionScreen";
export { RevisionsTab } from "./RevisionsTab";
export { RevisionsUi } from "./RevisionsUi";

/** What the editor supplies; the rest is the same for every board. */
export type RevisionsHost = Omit<RevisionsControllerOptions, "saveFile" | "notify">;

/** Revisions for the board the editor has open. */
export function openRevisions(host: RevisionsHost): RevisionsController {
  exposePdfToTests(host.canvas);
  return createRevisionsController({
    ...host,
    saveFile,
    notify: (kind, text, action) => showNotice(kind, text, action ? { action } : {}),
  });
}
