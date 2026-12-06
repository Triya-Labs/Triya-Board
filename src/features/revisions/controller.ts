import type { CasualScope } from "@/core/casualExport";
import { casualContent, casualScene, casualSuggestion } from "@/core/casualExport";
import { referencedFileIds } from "@/core/draftContent";
import { CROSSING_VIEW_FILL } from "@/core/limits";
import type {
  BoardRecord,
  PersistedAppState,
  RevisionRecord,
  StoredElement,
  StoredFile,
} from "@/core/model";
import {
  DEFAULT_REVISION_SCHEME,
  inIssueOrder,
  isRevisionDate,
  labelProblem,
  latestRevision,
  nextLabel,
  normaliseDescription,
  normaliseLabel,
  schemeSettingsOf,
} from "@/core/revisions";
import type { SceneElement, SheetChoice, SheetInfo } from "@/core/sheets";
import { listSheets, paperFamily } from "@/core/sheets";
import { stripDate } from "@/core/strip";
import type { CanvasApi } from "@/excalidraw";
import type { SheetsController } from "@/features/sheets";
import type { BuiltPdf, CrossingOnPage } from "@/pdf";
import { crossingOnPage, loadPdfEngine, NoSheetsError } from "@/pdf";
import type { Storage } from "@/storage";
import { DuplicateRevisionLabelError, storageGate } from "@/storage";
import { showStorageFull } from "@/ui/storageFullStore";

/**
 * Revisions of one open board (REV-1 … REV-10): the issue flow of ARCHITECTURE §7.3, the
 * revision list and its actions, and PDF export of the board as it stands. The React components
 * in this folder show what this holds and call its methods.
 */

/** What the user gives a revision when issuing it (REV-4). */
export interface IssueDetails {
  readonly label: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly description: string;
}

/** One page of the PDF that is about to be issued, with what the preview says about it. */
export interface PreviewPage {
  readonly sheetId: string;
  readonly number: number;
  /** The paper, in words: "A3 landscape". */
  readonly paper: string;
  readonly widthPt: number;
  readonly heightPt: number;
  /** The elements that cross the sheet's edge and are cut off there (SHT-6). */
  readonly crossing: readonly CrossingOnPage[];
}

/** A revision that is ready to be stored: the frozen board and the PDF made from it. */
export interface PreparedIssue {
  readonly details: IssueDetails;
  readonly elements: readonly StoredElement[];
  readonly appState: PersistedAppState;
  readonly files: readonly StoredFile[];
  readonly pdf: BuiltPdf;
  readonly pages: readonly PreviewPage[];
  /** What the canvas showed when the PDF was made. */
  readonly fingerprint: string;
}

/** What "Export PDF" asks on a board without sheets (OUT-4). */
export interface CasualExportOffer {
  /** What was selected when the question was asked. It is what "selection" exports. */
  readonly selectedIds: readonly string[];
  /** The paper offered first for each scope. There is none for an empty selection. */
  readonly suggestions: {
    readonly everything: SheetChoice;
    readonly selection: SheetChoice | undefined;
  };
}

/** The answer: what goes on the page, and the paper. */
export interface CasualExportChoice extends SheetChoice {
  readonly scope: CasualScope;
}

export type RevisionsDialog =
  /** The board has no sheet, so there is nothing to issue (REV-2). */
  | { readonly kind: "no-sheet" }
  /** The board has no sheet, so its PDF is one page around what is drawn (OUT-4). */
  | { readonly kind: "casual-export"; readonly offer: CasualExportOffer }
  | { readonly kind: "issue"; readonly details: IssueDetails; readonly problem?: string }
  | { readonly kind: "preview"; readonly prepared: PreparedIssue }
  | { readonly kind: "describe"; readonly revision: RevisionRecord }
  | { readonly kind: "withdraw"; readonly revision: RevisionRecord }
  | { readonly kind: "restore"; readonly revision: RevisionRecord };

export interface RevisionsState {
  /** The board's revisions, oldest first. Undefined until they have been read. */
  readonly revisions: readonly RevisionRecord[] | undefined;
  readonly panelOpen: boolean;
  readonly dialog: RevisionsDialog | undefined;
  /** What is being done right now, in words for the user. Nothing else can be started meanwhile. */
  readonly busy: string | undefined;
}

/** A file handed to the user: a download. */
export interface FileToSave {
  readonly bytes: ArrayBuffer;
  readonly fileName: string;
}

export interface RevisionsControllerOptions {
  readonly boardId: string;
  readonly storage: Storage;
  readonly canvas: CanvasApi;
  readonly sheets: Pick<SheetsController, "sceneForIssue" | "showRevisions" | "getState">;
  /** Whether this window may change the board. */
  readonly canWrite: () => boolean;
  /** Saves whatever on the canvas is not stored yet. */
  readonly flush: () => Promise<void>;
  /** Runs "Fit a sheet around my content" (SHT-5). */
  readonly fitSheet: () => void;
  /** Called with the board's record when an action here has changed it. */
  readonly onBoardChange: (board: BoardRecord) => void;
  /**
   * Puts the board's stored draft on the canvas in place of what it shows. What the canvas shows
   * is not saved first.
   */
  readonly reloadDraft: () => void;
  /** Opens another board. */
  readonly openBoard: (boardId: string) => void;
  readonly saveFile: (file: FileToSave) => void;
  /** Tells the user something in passing. */
  readonly notify: (kind: "info" | "error", text: string) => void;
  /** Today's date, `YYYY-MM-DD`. Replaceable for tests. */
  readonly today?: () => string;
  /** The PDF engine. Replaceable for tests. */
  readonly loadEngine?: typeof loadPdfEngine;
}

export interface RevisionsController {
  subscribe(listener: () => void): () => void;
  getState(): RevisionsState;

  togglePanel(): void;
  closePanel(): void;
  closeDialog(): void;

  /** Starts "Issue revision": asks for a sheet first if the board has none (REV-2). */
  startIssue(): Promise<void>;
  /** The no-sheet dialog's answer: fit a sheet around the content. */
  fitFirst(): void;
  /**
   * Takes the details, makes the PDF from the board as it will be frozen, and opens the preview
   * (ARCHITECTURE §7.3, steps 3 to 5). Nothing is stored.
   */
  preview(details: IssueDetails): Promise<void>;
  /** From the preview back to the details. Nothing was stored. */
  backToDetails(): void;
  /** Stores the previewed revision (step 6). */
  confirmIssue(): Promise<void>;
  /** Leaves the preview and shows a flagged element on the canvas, so it can be fixed. */
  showOnCanvas(elementId: string): void;

  /**
   * "Export PDF": the board as it stands. A board with nothing unissued gets the stored PDF of
   * its latest revision; any other gets a new PDF marked DRAFT (REV-9). A board without sheets
   * is asked what to put on one page (OUT-4).
   */
  exportCurrent(): Promise<void>;
  /**
   * The casual export's answer: a PDF of one page, handed to the user. It is not a revision and
   * nothing of it is stored; the board gets no sheet.
   */
  exportCasual(choice: CasualExportChoice): Promise<void>;
  /** Hands out the PDF stored with a revision, byte for byte (REV-7). */
  exportStored(revisionId: string): Promise<void>;

  startDescribing(revisionId: string): void;
  saveDescription(description: string): Promise<void>;
  startWithdrawing(revisionId: string): void;
  confirmWithdraw(): Promise<void>;
  startRestoring(revisionId: string): void;
  confirmRestore(): Promise<void>;
  openAsNewBoard(revisionId: string): Promise<void>;

  dispose(): void;
}

const NOTHING_TO_EXPORT = "There is nothing on this board to export yet.";

const asStored = (elements: readonly SceneElement[]) =>
  elements as unknown as readonly StoredElement[];

function previewPages(elements: readonly SceneElement[], pdf: BuiltPdf): PreviewPage[] {
  const sheets = new Map<string, SheetInfo>(listSheets(elements).map((sheet) => [sheet.id, sheet]));
  return pdf.pages.map((page) => {
    const sheet = sheets.get(page.sheetId);
    return {
      sheetId: page.sheetId,
      number: page.number,
      paper: sheet?.label ?? "",
      widthPt: page.widthPt,
      heightPt: page.heightPt,
      crossing: sheet ? crossingOnPage(sheet, elements) : [],
    };
  });
}

export function createRevisionsController(
  options: RevisionsControllerOptions,
): RevisionsController {
  const { boardId, storage, canvas, sheets, canWrite, notify } = options;
  const today = options.today ?? (() => stripDate(new Date()));
  const loadEngine = options.loadEngine ?? loadPdfEngine;
  const listeners = new Set<() => void>();
  let disposed = false;
  let state: RevisionsState = {
    revisions: undefined,
    panelOpen: false,
    dialog: undefined,
    busy: undefined,
  };

  const update = (changes: Partial<RevisionsState>) => {
    if (disposed) return;
    state = { ...state, ...changes };
    for (const listener of [...listeners]) listener();
  };

  /** The board's revisions changed here: the list and the title strips follow. */
  const setRevisions = (revisions: readonly RevisionRecord[]) => {
    update({ revisions });
    if (!disposed) sheets.showRevisions(revisions.map(stripRow));
  };

  storage.revisions.listByBoard(boardId).then(
    (revisions) => update({ revisions: inIssueOrder(revisions) }),
    (error: unknown) => console.error("The board's revisions could not be read", error),
  );

  /**
   * Runs one action at a time, with a word to the user while it lasts. An action that fails says
   * so and leaves things as they were.
   */
  const run = async (busy: string, failure: string, action: () => Promise<void>) => {
    if (state.busy !== undefined || disposed) return;
    update({ busy });
    try {
      await action();
    } catch (error) {
      console.error(failure, error);
      notify("error", failure);
    } finally {
      update({ busy: undefined });
    }
  };

  const find = (revisionId: string) =>
    state.revisions?.find((revision) => revision.id === revisionId);

  const hasSheets = () => listSheets(canvas.getElements() as readonly SceneElement[]).length > 0;

  /** The image files the elements use, as far as the canvas holds their data. */
  const filesOf = (elements: readonly StoredElement[]) => {
    const wanted = referencedFileIds(elements);
    const available = canvas.availableFileIds(wanted);
    return { complete: available.length === wanted.length, files: canvas.collectFiles(available) };
  };

  /** Asks what to put on the one page of a board without sheets (OUT-4). */
  const offerCasualExport = () => {
    const elements = canvas.getElements() as readonly SceneElement[];
    const prefer = paperFamily(sheets.getState().choice.size);
    const everything = casualSuggestion(casualContent(elements, "everything"), prefer);
    if (!everything) {
      notify("info", NOTHING_TO_EXPORT);
      return;
    }
    const selectedIds = canvas.getSelectedElementIds();
    const selection = casualSuggestion(casualContent(elements, "selection", selectedIds), prefer);
    update({
      dialog: {
        kind: "casual-export",
        offer: { selectedIds, suggestions: { everything, selection } },
      },
    });
  };

  const controller: RevisionsController = {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getState: () => state,

    togglePanel: () => update({ panelOpen: !state.panelOpen }),
    closePanel: () => update({ panelOpen: false }),
    closeDialog: () => {
      if (state.busy === undefined) update({ dialog: undefined });
    },

    async startIssue() {
      const { revisions } = state;
      if (!canWrite() || !revisions || state.busy !== undefined) return;
      if (!hasSheets()) {
        update({ dialog: { kind: "no-sheet" } });
        return;
      }
      let suggestion = "";
      try {
        const board = await storage.boards.get(boardId);
        const project = board ? await storage.projects.get(board.projectId) : undefined;
        suggestion =
          nextLabel(
            project ? schemeSettingsOf(project) : { scheme: DEFAULT_REVISION_SCHEME },
            revisions.map((revision) => revision.label),
          ) ?? "";
      } catch (error) {
        // Without a suggestion the label is typed by hand.
        console.error("The project's revision scheme could not be read", error);
      }
      update({
        dialog: { kind: "issue", details: { label: suggestion, date: today(), description: "" } },
      });
    },

    fitFirst() {
      update({ dialog: undefined });
      options.fitSheet();
    },

    async preview(entered) {
      const { revisions } = state;
      if (!canWrite() || !revisions) return;
      const details: IssueDetails = {
        label: normaliseLabel(entered.label),
        date: entered.date,
        description: normaliseDescription(entered.description),
      };
      const problem =
        labelProblem(
          details.label,
          revisions.map((revision) => revision.label),
        ) ?? (isRevisionDate(details.date) ? null : "Give the revision a date.");
      if (problem) {
        update({ dialog: { kind: "issue", details, problem } });
        return;
      }
      await run("Making the PDF…", "The PDF could not be made. Nothing was issued.", async () => {
        // What is frozen is what is stored: the draft is brought up to date first.
        await options.flush();
        const snapshot = canvas.snapshotScene();
        const board = await storage.boards.get(boardId);
        if (!snapshot || !board) throw new Error("The board is no longer open");

        const elements = await sheets.sceneForIssue([...revisions.map(stripRow), details]);
        if (!elements) throw new Error("The title strips could not be worked out");
        const stored = asStored(elements);
        const { complete, files } = filesOf(stored);
        if (!complete) {
          notify(
            "error",
            "A picture on this board has not finished loading. Try again in a moment.",
          );
          return;
        }
        const engine = await loadEngine();
        const pdf = await engine.buildPdf({
          elements,
          identity: { title: board.title, number: board.number, revision: details.label },
          draft: false,
          tools: canvas.printTools(),
        });
        update({
          dialog: {
            kind: "preview",
            prepared: {
              details,
              elements: stored,
              appState: snapshot.appState,
              files,
              pdf,
              pages: previewPages(elements, pdf),
              fingerprint: snapshot.fingerprint,
            },
          },
        });
      });
    },

    backToDetails() {
      const { dialog } = state;
      if (dialog?.kind !== "preview" || state.busy !== undefined) return;
      update({ dialog: { kind: "issue", details: dialog.prepared.details } });
    },

    async confirmIssue() {
      const { dialog, revisions } = state;
      if (dialog?.kind !== "preview" || !revisions || !canWrite()) return;
      const { prepared } = dialog;
      const { details } = prepared;
      await run("Issuing…", "The revision could not be stored. Nothing was issued.", async () => {
        // The PDF shows the board as it was when the preview was made. If the board has moved on
        // since, issuing would freeze something the user has not seen.
        if (canvas.snapshotScene()?.fingerprint !== prepared.fingerprint) {
          notify("error", "The board changed while the preview was open. Preview it again.");
          update({ dialog: { kind: "issue", details } });
          return;
        }
        const gate = await storageGate("revision");
        if (!gate.allowed) {
          update({ dialog: undefined });
          showStorageFull(gate.message);
          return;
        }
        try {
          const change = await storage.revisions.issue({
            boardId,
            ...details,
            elements: prepared.elements,
            appState: prepared.appState,
            files: prepared.files,
            pdf: prepared.pdf.bytes,
            pdfEngine: prepared.pdf.engine,
            pdfFileName: prepared.pdf.fileName,
          });
          update({ dialog: undefined });
          options.onBoardChange(change.board);
          setRevisions([...revisions, change.revision]);
          notify("info", `Rev ${change.revision.label} was issued.`);
        } catch (error) {
          // Another window issued the same label in the meantime.
          if (!(error instanceof DuplicateRevisionLabelError)) throw error;
          const latest = inIssueOrder(await storage.revisions.listByBoard(boardId));
          update({
            revisions: latest,
            dialog: {
              kind: "issue",
              details,
              problem:
                labelProblem(
                  details.label,
                  latest.map((revision) => revision.label),
                ) ?? undefined,
            },
          });
        }
      });
    },

    showOnCanvas(elementId) {
      if (state.busy !== undefined) return;
      update({ dialog: undefined, panelOpen: false });
      canvas.selectElements([elementId]);
      canvas.showElements([elementId], CROSSING_VIEW_FILL);
    },

    async exportCurrent() {
      if (state.busy !== undefined) return;
      if (!hasSheets()) {
        offerCasualExport();
        return;
      }
      await run("Making the PDF…", "The PDF could not be made.", async () => {
        await options.flush();
        const board = await storage.boards.get(boardId);
        if (!board) throw new Error("The board is no longer open");
        const latest = latestRevision(await storage.revisions.listByBoard(boardId));
        // Nothing has changed since the latest revision: its PDF is the board's PDF.
        if (latest && board.draftHash === board.issuedHash) {
          options.saveFile(await storage.revisions.pdf(latest.id));
          return;
        }
        const engine = await loadEngine();
        try {
          const pdf = await engine.buildPdf({
            elements: canvas.getElements() as readonly SceneElement[],
            identity: {
              title: board.title,
              number: board.number,
              revision: latest?.label ?? null,
            },
            // Not issued, or changed since: the pages say so (REV-9).
            draft: true,
            tools: canvas.printTools(),
          });
          options.saveFile({ bytes: pdf.bytes, fileName: pdf.fileName });
        } catch (error) {
          // The last sheet went while the PDF was being made.
          if (!(error instanceof NoSheetsError)) throw error;
          offerCasualExport();
        }
      });
    },

    async exportCasual(choice) {
      const { dialog } = state;
      if (dialog?.kind !== "casual-export") return;
      const { selectedIds } = dialog.offer;
      await run("Making the PDF…", "The PDF could not be made.", async () => {
        const content = casualContent(
          canvas.getElements() as readonly SceneElement[],
          choice.scope,
          selectedIds,
        );
        const scene = casualScene(content, choice);
        if (!scene) {
          update({ dialog: undefined });
          notify("info", NOTHING_TO_EXPORT);
          return;
        }
        const board = await storage.boards.get(boardId);
        if (!board) throw new Error("The board is no longer open");
        const latest = latestRevision(await storage.revisions.listByBoard(boardId));
        const engine = await loadEngine();
        const pdf = await engine.buildPdf({
          elements: scene.elements,
          identity: { title: board.title, number: board.number, revision: latest?.label ?? null },
          // Not a revision: the page says so, like any PDF of unissued work (REV-9).
          draft: true,
          tools: canvas.printTools(),
        });
        options.saveFile({ bytes: pdf.bytes, fileName: pdf.fileName });
        update({ dialog: undefined });
      });
    },

    async exportStored(revisionId) {
      await run("Getting the PDF…", "The stored PDF could not be read.", async () => {
        options.saveFile(await storage.revisions.pdf(revisionId));
      });
    },

    startDescribing(revisionId) {
      const revision = find(revisionId);
      if (revision && canWrite()) update({ dialog: { kind: "describe", revision } });
    },

    async saveDescription(description) {
      const { dialog, revisions } = state;
      if (dialog?.kind !== "describe" || !revisions) return;
      const { id } = dialog.revision;
      await run("Saving…", "The description could not be saved.", async () => {
        const changed = await storage.revisions.updateDescription(id, description);
        update({ dialog: undefined });
        setRevisions(revisions.map((revision) => (revision.id === id ? changed : revision)));
      });
    },

    startWithdrawing(revisionId) {
      const revision = find(revisionId);
      if (revision && canWrite()) update({ dialog: { kind: "withdraw", revision } });
    },

    async confirmWithdraw() {
      const { dialog, revisions } = state;
      if (dialog?.kind !== "withdraw" || !revisions) return;
      const { id, label } = dialog.revision;
      await run("Withdrawing…", `Rev ${label} could not be withdrawn.`, async () => {
        const { board } = await storage.revisions.withdraw(id);
        update({ dialog: undefined });
        options.onBoardChange(board);
        setRevisions(revisions.filter((revision) => revision.id !== id));
        notify("info", `Rev ${label} was withdrawn. It stays in the Trash for 30 days.`);
      });
    },

    startRestoring(revisionId) {
      const revision = find(revisionId);
      if (revision && canWrite()) update({ dialog: { kind: "restore", revision } });
    },

    async confirmRestore() {
      const { dialog } = state;
      if (dialog?.kind !== "restore") return;
      const { id, label } = dialog.revision;
      await run("Restoring…", `Rev ${label} could not be restored.`, async () => {
        // The draft that goes to the Trash is the board as the canvas shows it.
        await options.flush();
        const { board } = await storage.revisions.restoreIntoBoard(id);
        update({ dialog: undefined, panelOpen: false });
        options.onBoardChange(board);
        notify(
          "info",
          `The board is as it was at Rev ${label}. The draft it replaced is in the Trash.`,
        );
        options.reloadDraft();
      });
    },

    async openAsNewBoard(revisionId) {
      await run("Making the board…", "The new board could not be made.", async () => {
        const board = await storage.revisions.openAsNewBoard(revisionId);
        options.openBoard(board.id);
      });
    },

    dispose() {
      disposed = true;
      listeners.clear();
    },
  };
  return controller;
}

/** What a title strip takes from a revision. */
function stripRow(revision: Pick<RevisionRecord, "label" | "date" | "description">) {
  return { label: revision.label, date: revision.date, description: revision.description };
}
