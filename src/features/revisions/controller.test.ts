import "fake-indexeddb/auto";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { afterEach, describe, expect, it } from "vitest";
import type { BoardRecord, StoredElement, StoredFile } from "@/core/model";
import type { SceneElement, SheetChoice } from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
import type { SheetsState } from "@/features/sheets";
import { buildPdf } from "@/pdf/document";
import { fakeCanvas, shape, sheet, text } from "@/pdf/testSupport";
import type { TestStorage } from "@/storage/testSupport";
import { openTestStorage } from "@/storage/testSupport";
import type { FileToSave, RevisionsControllerOptions } from "./controller";
import { createRevisionsController } from "./controller";

const opened: TestStorage[] = [];
afterEach(() => {
  for (const test of opened.splice(0)) test.storage.close();
});

/** An A4 landscape sheet at the origin with a rectangle on it, and a note beside it. */
const DRAWING: readonly SceneElement[] = [
  sheet("s1", "A4", "landscape", 1),
  { ...shape("on-sheet", 100, 100), frameId: "s1" },
  shape("scratch", 3000, 100),
];

/** What a title strip's revision field would be: enough to tell the frozen board apart. */
const stripField = (label: string) =>
  ({
    ...text("s1:strip:field:revision", 900, 700, label, { fontSize: 10 }),
    frameId: "s1",
    customData: { triya: { v: 1, kind: "titleStrip", sheetId: "s1", part: "field:revision" } },
  }) as SceneElement;

interface Options {
  readonly elements?: readonly SceneElement[];
  readonly canWrite?: boolean;
  /** The paper last chosen for a sheet. */
  readonly paper?: SheetChoice;
  readonly board?: { title?: string; number?: string | null; projectId?: string };
}

async function start(options: Options = {}) {
  const test = await openTestStorage();
  opened.push(test);
  const { storage } = test;
  const board = await storage.boards.create({ title: "Inlet manifold", ...options.board });

  const canvasState = {
    elements: (options.elements ?? DRAWING) as readonly SceneElement[],
    view: 0,
    /** File ids the canvas has no data for yet. */
    loading: [] as string[],
    selected: [] as string[],
    shown: [] as string[],
  };
  // The canvas as the PDF engine sees it, stood in for: there is no browser here.
  const printing = fakeCanvas();
  const canvas = {
    getElements: () => canvasState.elements,
    snapshotScene: () => ({
      elements: canvasState.elements as unknown as readonly StoredElement[],
      appState: { scrollX: canvasState.view },
      fingerprint: `${JSON.stringify(canvasState.elements)}|${canvasState.view}`,
      contentFingerprint: JSON.stringify(canvasState.elements),
    }),
    availableFileIds: (ids: readonly string[]) =>
      ids.filter((id) => !canvasState.loading.includes(id)),
    collectFiles: (ids: readonly string[]): StoredFile[] =>
      ids.map((id) => ({
        id,
        blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
        mimeType: "image/png",
      })),
    printTools: () => printing.tools,
    getSelectedElementIds: () => canvasState.selected,
    selectElements: (ids: readonly string[]) => {
      canvasState.selected = [...ids];
    },
    showElements: (ids: readonly string[]) => {
      canvasState.shown = [...ids];
    },
  } as unknown as CanvasApi;

  const calls = {
    flushed: 0,
    fitted: 0,
    reloaded: 0,
    boards: [] as BoardRecord[],
    opened: [] as string[],
    files: [] as FileToSave[],
    notices: [] as string[],
    /** The action each notice offered, by its place in `notices`. */
    actions: [] as ({ label: string; run: () => void } | undefined)[],
    strips: [] as string[][],
    placing: 0,
  };
  /** The sheet tools as the controller sees them: a dialog that may be open, and listeners. */
  const sheetTools = {
    dialog: undefined as SheetsState["dialog"],
    listeners: new Set<() => void>(),
    set(dialog: SheetsState["dialog"]) {
      sheetTools.dialog = dialog;
      for (const listener of [...sheetTools.listeners]) listener();
    },
  };
  const host: RevisionsControllerOptions = {
    // The real engine, with the stand-in for the one part that needs a browser.
    loadEngine: async () => ({
      ...(await import("@/pdf/document")),
      buildPdf: (request) => buildPdf(request, printing.options),
    }),
    boardId: board.id,
    storage,
    canvas,
    sheets: {
      // The real one reconciles the strips; here the frozen board gets one field saying the label.
      sceneForIssue: async (revisions) => [
        ...canvasState.elements,
        stripField(revisions.at(-1)?.label ?? "–"),
      ],
      showRevisions: (revisions) => void calls.strips.push(revisions.map((r) => r.label)),
      getState: () =>
        ({
          choice: options.paper ?? { size: "A3", orientation: "landscape" },
          dialog: sheetTools.dialog,
        }) as SheetsState,
      subscribe: (listener) => {
        sheetTools.listeners.add(listener);
        return () => void sheetTools.listeners.delete(listener);
      },
      startPlacing: () => {
        calls.placing += 1;
        sheetTools.set({ kind: "place" });
      },
    },
    canWrite: () => options.canWrite ?? true,
    flush: async () => {
      calls.flushed += 1;
      // The editor's autosave: what the canvas shows is the stored draft.
      await storage.drafts.save({
        boardId: board.id,
        elements: canvasState.elements as unknown as readonly StoredElement[],
        appState: {},
        files: [],
      });
    },
    fitSheet: () => {
      calls.fitted += 1;
    },
    onBoardChange: (changed) => void calls.boards.push(changed),
    reloadDraft: () => {
      calls.reloaded += 1;
    },
    openBoard: (id) => void calls.opened.push(id),
    saveFile: (file) => void calls.files.push(file),
    notify: (kind, text, action) => {
      calls.notices.push(`${kind}: ${text}`);
      calls.actions.push(action);
    },
    today: () => "2026-12-06",
  };
  const controller = createRevisionsController(host);
  // The list is read when the controller starts.
  await expect.poll(() => controller.getState().revisions).toBeDefined();
  return { ...test, board, controller, canvasState, calls, printing, sheetTools };
}

type Started = Awaited<ReturnType<typeof start>>;

/** Issues a revision through the controller: details, preview, confirmation. */
async function issue(started: Started, label?: string, description = "") {
  const { controller } = started;
  await controller.startIssue();
  const { dialog } = controller.getState();
  if (dialog?.kind !== "issue") throw new Error("The issue dialog did not open");
  await controller.preview({
    ...dialog.details,
    description,
    label: label ?? dialog.details.label,
  });
  expect(controller.getState().dialog?.kind).toBe("preview");
  await controller.confirmIssue();
  expect(controller.getState().dialog).toBeUndefined();
}

async function pdfFacts(bytes: ArrayBuffer) {
  const task = getDocument({ data: new Uint8Array(bytes.slice(0)), verbosity: 0 });
  const document = await task.promise;
  const texts: string[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    texts.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }
  const { info } = await document.getMetadata();
  const facts = { pages: document.numPages, texts, title: (info as { Title?: string }).Title };
  await task.destroy();
  return facts;
}

/** The size of each page, in points to two places. */
async function pageSizes(bytes: ArrayBuffer | undefined) {
  const task = getDocument({
    data: new Uint8Array((bytes ?? new ArrayBuffer(0)).slice(0)),
    verbosity: 0,
  });
  const document = await task.promise;
  const sizes: { width: number; height: number }[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const [, , width = 0, height = 0] = (await document.getPage(number)).view;
    sizes.push({ width: Math.round(width * 100) / 100, height: Math.round(height * 100) / 100 });
  }
  await task.destroy();
  return sizes;
}

const labels = (started: Started) =>
  (started.controller.getState().revisions ?? []).map((revision) => revision.label);

describe("starting to issue (REV-2, REV-3)", () => {
  it("offers to fit a sheet when the board has none", async () => {
    const started = await start({ elements: [shape("only", 0, 0)] });
    await started.controller.startIssue();
    expect(started.controller.getState().dialog).toEqual({ kind: "no-sheet" });

    started.controller.fitFirst();
    expect(started.calls.fitted).toBe(1);
    expect(started.controller.getState().dialog).toBeUndefined();
  });

  it("suggests the first label of the project's scheme and today's date", async () => {
    const test = await start();
    await test.controller.startIssue();
    expect(test.controller.getState().dialog).toEqual({
      kind: "issue",
      details: { label: "A", date: "2026-12-06", description: "" },
    });
  });

  it("follows the scheme of the board's project", async () => {
    const started = await start();
    const own = await started.storage.projects.create({
      name: "Pump station",
      revisionScheme: "p-numbers",
    });
    await started.storage.boards.move(started.board.id, { projectId: own.id, folderId: null });
    await started.controller.startIssue();
    expect(started.controller.getState().dialog).toMatchObject({ details: { label: "P1" } });
  });

  it("does not start in a window that may not write", async () => {
    const started = await start({ canWrite: false });
    await started.controller.startIssue();
    expect(started.controller.getState().dialog).toBeUndefined();
  });
});

describe("issuing a board without a sheet carries on once it has one (UI-15)", () => {
  it("says what to do on an empty board, with Insert PDF, and opens nothing", async () => {
    const started = await start({ elements: [] });
    await started.controller.startIssue();
    expect(started.controller.getState().dialog).toBeUndefined();
    expect(started.calls.notices).toEqual(["info: Draw something or insert a PDF to get started."]);
  });

  it("goes on to the details after Fit to drawing", async () => {
    const started = await start({ elements: [shape("only", 0, 0)] });
    // Fitting puts a sheet around the drawing at once.
    const fitted = [...started.canvasState.elements];
    await started.controller.startIssue();
    expect(started.controller.getState().issueWaitsForSheet).toBe(true);
    started.canvasState.elements = [sheet("s1", "A4", "landscape", 1), ...fitted];
    started.controller.fitFirst();
    // Not before the sheet tools have settled: they may still ask for the author's name.
    expect(started.controller.getState().dialog).toBeUndefined();
    started.sheetTools.set({ kind: "author", first: true });
    await Promise.resolve();
    expect(started.controller.getState().dialog).toBeUndefined();
    started.sheetTools.set(undefined);
    await expect.poll(() => started.controller.getState().dialog?.kind).toBe("issue");
    expect(started.controller.getState().issueWaitsForSheet).toBe(false);
  });

  it("goes on to the details after a sheet is placed, and lets go when the placing is cancelled", async () => {
    const started = await start({ elements: [shape("only", 0, 0)] });
    await started.controller.startIssue();
    started.controller.placeFirst();
    expect(started.calls.placing).toBe(1);
    expect(started.controller.getState().dialog).toBeUndefined();

    // Cancelled: the paper dialog closes with no sheet on the board.
    started.sheetTools.set(undefined);
    await expect.poll(() => started.controller.getState().issueWaitsForSheet).toBe(false);
    expect(started.controller.getState().dialog).toBeUndefined();

    // Placed: the issue carries on to its details.
    await started.controller.startIssue();
    started.controller.placeFirst();
    started.canvasState.elements = [sheet("s1", "A4", "landscape", 1), shape("only", 0, 0)];
    started.sheetTools.set(undefined);
    await expect.poll(() => started.controller.getState().dialog?.kind).toBe("issue");
  });

  it("lets go of the issue when the question is closed", async () => {
    const started = await start({ elements: [shape("only", 0, 0)] });
    await started.controller.startIssue();
    started.controller.closeDialog();
    expect(started.controller.getState().issueWaitsForSheet).toBe(false);
  });
});

describe("measuring the board for the readiness check (UI-15)", () => {
  it("counts sheets and content", async () => {
    const started = await start();
    started.controller.measure();
    expect(started.controller.getState().measure).toEqual({
      hasContent: true,
      sheetCount: 1,
      storageCritical: false,
    });
    started.canvasState.elements = [];
    started.controller.measure();
    expect(started.controller.getState().measure).toMatchObject({
      hasContent: false,
      sheetCount: 0,
    });
  });
});

describe("the preview (REV-2, ARCHITECTURE §7.3)", () => {
  it("refuses a blank label and a date that is none, and says why", async () => {
    const started = await start();
    await started.controller.preview({ label: "  ", date: "2026-12-06", description: "" });
    expect(started.controller.getState().dialog).toMatchObject({
      kind: "issue",
      problem: "Give the revision a label, such as A or P1.",
    });
    await started.controller.preview({ label: "A", date: "2026-02-30", description: "" });
    expect(started.controller.getState().dialog).toMatchObject({
      kind: "issue",
      problem: "Give the revision a date.",
    });
    expect(started.printing.vectorised).toEqual([]);
  });

  it("refuses a label the board already has, whatever its case", async () => {
    const started = await start();
    await issue(started, "A");
    await started.controller.preview({ label: " a ", date: "2026-12-06", description: "" });
    expect(started.controller.getState().dialog).toMatchObject({
      kind: "issue",
      details: { label: "a" },
      problem: "This board already has a Rev a. Choose another label.",
    });
    expect(labels(started)).toEqual(["A"]);
  });

  it("makes the PDF from the board as it will be frozen, and stores nothing", async () => {
    const started = await start();
    const before = await started.db.blobs.count();
    await started.controller.preview({
      label: " B ",
      date: "2026-12-06",
      description: "  For   review ",
    });

    const { dialog } = started.controller.getState();
    if (dialog?.kind !== "preview") throw new Error("The preview did not open");
    const { prepared } = dialog;
    expect(prepared.details).toEqual({ label: "B", date: "2026-12-06", description: "For review" });
    // The draft was brought up to date first, and the frozen board says the new revision.
    expect(started.calls.flushed).toBe(1);
    expect(prepared.elements.map((element) => element.id)).toEqual([
      "s1",
      "on-sheet",
      "scratch",
      "s1:strip:field:revision",
    ]);
    expect(prepared.elements.at(-1)).toMatchObject({ text: "B" });
    // One page for the one sheet, with what is on the sheet and not the scratch beside it.
    expect(prepared.pdf.fileName).toBe("Rev B Inlet manifold.pdf");
    expect(prepared.pages).toMatchObject([{ sheetId: "s1", number: 1, paper: "A4 landscape" }]);
    expect(prepared.pdf.pages[0]?.drawn).toEqual([
      { elementId: "on-sheet", type: "rectangle", emitter: "vector" },
      { elementId: "s1:strip:field:revision", type: "text", emitter: "text" },
    ]);
    const facts = await pdfFacts(prepared.pdf.bytes);
    expect(facts).toMatchObject({ pages: 1, title: "Rev B Inlet manifold" });
    expect(facts.texts.join(" ")).not.toContain("DRAFT");

    expect(await started.db.revisions.count()).toBe(0);
    expect(await started.db.blobs.count()).toBe(before);
    expect(started.calls.strips).toEqual([]);
  });

  it("lists what crosses the sheet's edge, with its place on the page", async () => {
    const paper = DRAWING[0];
    if (!paper) throw new Error("No sheet");
    const crossing = { ...shape("over", paper.width - 20, 100, 60, 40), frameId: "s1" };
    const started = await start({ elements: [...DRAWING, crossing] });
    await started.controller.preview({ label: "A", date: "2026-12-06", description: "" });
    const { dialog } = started.controller.getState();
    if (dialog?.kind !== "preview") throw new Error("The preview did not open");
    const [page] = dialog.prepared.pages;
    expect(page?.crossing.map((flag) => flag.elementId)).toEqual(["over"]);
    // Its right edge lies beyond the page.
    const right = Math.max(...(page?.crossing[0]?.quad.map(([x]) => x) ?? []));
    expect(right).toBeGreaterThan(page?.widthPt ?? 0);

    started.controller.showOnCanvas("over");
    expect(started.controller.getState().dialog).toBeUndefined();
    expect(started.canvasState.selected).toEqual(["over"]);
    expect(started.canvasState.shown).toEqual(["over"]);
    expect(await started.db.revisions.count()).toBe(0);
  });

  it("does not freeze a board whose picture is still loading", async () => {
    const picture: SceneElement = { ...shape("pic", 200, 200), type: "image", frameId: "s1" };
    const started = await start({
      elements: [...DRAWING, { ...picture, fileId: "file-1" } as SceneElement],
    });
    started.canvasState.loading = ["file-1"];
    await started.controller.preview({ label: "A", date: "2026-12-06", description: "" });
    expect(started.controller.getState().dialog?.kind).not.toBe("preview");
    expect(started.calls.notices).toEqual([
      "error: A picture on this board has not finished loading. Try again in a moment.",
    ]);
  });

  it("goes back to the details with what was typed", async () => {
    const started = await start();
    await started.controller.preview({ label: "C", date: "2026-11-30", description: "Third" });
    started.controller.backToDetails();
    expect(started.controller.getState().dialog).toEqual({
      kind: "issue",
      details: { label: "C", date: "2026-11-30", description: "Third" },
    });
  });
});

describe("confirming (REV-1, REV-4)", () => {
  it("stores the revision, tells the strips and the editor, and continues the sequence", async () => {
    const started = await start();
    await issue(started, undefined, "For review");

    const [revision] = await started.storage.revisions.listByBoard(started.board.id);
    expect(revision).toMatchObject({
      label: "A",
      seq: 1,
      date: "2026-12-06",
      description: "For review",
      pdfEngine: "vector-1",
      pdfFileName: "Rev A Inlet manifold.pdf",
    });
    const board = await started.storage.boards.get(started.board.id);
    expect(board?.issuedHash).toBe(board?.draftHash);
    expect(started.calls.boards.at(-1)).toEqual(board);
    expect(started.calls.strips).toEqual([["A"]]);
    expect(labels(started)).toEqual(["A"]);
    expect(started.calls.notices).toEqual(["info: Rev A issued"]);
    // The message offers the PDF that was just stored.
    expect(started.calls.actions[0]?.label).toBe("Download issued PDF");
    started.calls.actions[0]?.run();
    await expect.poll(() => started.calls.files.length).toBe(1);
    expect(started.calls.files[0]?.fileName).toBe("Rev A Inlet manifold.pdf");
    // The draft is the frozen board, strip and all.
    const draft = await started.storage.drafts.get(started.board.id);
    expect(draft?.elements.at(-1)).toMatchObject({ id: "s1:strip:field:revision", text: "A" });

    await started.controller.startIssue();
    expect(started.controller.getState().dialog).toMatchObject({ details: { label: "B" } });
  });

  it("does not freeze a board that changed after the preview was made", async () => {
    const started = await start();
    await started.controller.preview({ label: "A", date: "2026-12-06", description: "" });
    started.canvasState.elements = [...started.canvasState.elements, shape("late", 150, 150)];

    await started.controller.confirmIssue();
    expect(started.controller.getState().dialog).toMatchObject({
      kind: "issue",
      details: { label: "A" },
    });
    expect(started.calls.notices).toEqual([
      "error: The board changed while the preview was open. Preview it again.",
    ]);
    expect(await started.db.revisions.count()).toBe(0);
  });

  it("still issues when only the view moved while the preview was open (D-086)", async () => {
    const started = await start();
    await started.controller.preview({ label: "A", date: "2026-12-06", description: "" });
    // As when a sheet just placed is still scrolling into view, or the user pans.
    started.canvasState.view = 240;

    await started.controller.confirmIssue();
    expect(started.controller.getState().dialog).toBeUndefined();
    expect(started.calls.notices).toEqual(["info: Rev A issued"]);
    expect(await started.db.revisions.count()).toBe(1);
  });

  it("stores nothing when storing fails, and says so", async () => {
    const started = await start();
    await started.controller.preview({ label: "A", date: "2026-12-06", description: "" });
    const { revisions } = started.storage;
    const original = revisions.issue;
    revisions.issue = async () => {
      throw new Error("The disk is full");
    };
    await started.controller.confirmIssue();
    revisions.issue = original;

    expect(started.calls.notices).toEqual([
      "error: The revision could not be stored. Nothing was issued.",
    ]);
    // The preview is still there to try again from.
    expect(started.controller.getState().dialog?.kind).toBe("preview");
    expect(started.controller.getState().busy).toBeUndefined();
    expect(labels(started)).toEqual([]);
  });
});

describe("Export PDF (REV-9, OUT-3)", () => {
  it("marks the PDF of a board that was never issued as a draft", async () => {
    const started = await start({ board: { number: "SK-001" } });
    await started.controller.exportCurrent();
    // It is shown first, with what is left out, and handed out from there (UI-15).
    const { dialog } = started.controller.getState();
    expect(dialog?.kind).toBe("draft-preview");
    if (dialog?.kind !== "draft-preview") return;
    expect(dialog.prepared.pdf.fileName).toBe("SK-001 Inlet manifold DRAFT.pdf");
    expect(dialog.prepared.pages).toHaveLength(1);
    expect(dialog.prepared.outside).toEqual([{ id: "scratch", type: "rectangle" }]);
    expect(started.calls.files).toEqual([]);
    started.controller.downloadDraft();
    expect(started.controller.getState().dialog).toBeUndefined();
    const [file] = started.calls.files;
    expect(file?.fileName).toBe("SK-001 Inlet manifold DRAFT.pdf");
    const facts = await pdfFacts(file?.bytes ?? new ArrayBuffer(0));
    expect(facts.pages).toBe(1);
    expect(facts.texts[0]).toContain("DRAFT");
    expect(await started.db.revisions.count()).toBe(0);
  });

  it("hands out the issued PDF itself while nothing has changed since", async () => {
    const started = await start();
    await issue(started);
    const [revision] = await started.storage.revisions.listByBoard(started.board.id);
    const stored = await started.storage.revisions.pdf(revision?.id ?? "");
    // The canvas shows what was frozen.
    const draft = await started.storage.drafts.get(started.board.id);
    started.canvasState.elements = (draft?.elements ?? []) as unknown as SceneElement[];

    await started.controller.exportCurrent();
    const [file] = started.calls.files;
    expect(file?.fileName).toBe("Rev A Inlet manifold.pdf");
    expect(new Uint8Array(file?.bytes ?? new ArrayBuffer(0))).toEqual(new Uint8Array(stored.bytes));
  });

  it("marks the PDF as a draft once the board has changed since the latest revision", async () => {
    const started = await start();
    await issue(started);
    started.canvasState.elements = [...started.canvasState.elements, shape("new", 300, 300)];

    await started.controller.exportCurrent();
    started.controller.downloadDraft();
    const [file] = started.calls.files;
    expect(file?.fileName).toBe("Rev A Inlet manifold DRAFT.pdf");
    const facts = await pdfFacts(file?.bytes ?? new ArrayBuffer(0));
    expect(facts.texts[0]).toContain("DRAFT");
    // The issued revision is as it was.
    expect(labels(started)).toEqual(["A"]);
  });

  it("hands out a revision's stored PDF byte for byte (REV-7)", async () => {
    const started = await start();
    await issue(started);
    const [revision] = await started.storage.revisions.listByBoard(started.board.id);
    const stored = await started.storage.revisions.pdf(revision?.id ?? "");
    await started.controller.exportStored(revision?.id ?? "");
    expect(started.calls.files).toEqual([stored]);
  });
});

describe("after issue (REV-5, REV-6, REV-8)", () => {
  it("corrects a description, and the strips follow", async () => {
    const started = await start();
    await issue(started, "A", "Isued for reveiw");
    const [revision] = started.controller.getState().revisions ?? [];

    started.controller.startDescribing(revision?.id ?? "");
    expect(started.controller.getState().dialog).toMatchObject({ kind: "describe" });
    await started.controller.saveDescription("Issued for review");

    expect(started.controller.getState().dialog).toBeUndefined();
    expect(started.controller.getState().revisions?.[0]).toMatchObject({
      label: "A",
      date: "2026-12-06",
      description: "Issued for review",
    });
    expect(started.calls.strips).toHaveLength(2);
  });

  it("withdraws the latest revision after the confirmation, and frees its label", async () => {
    const started = await start();
    await issue(started);
    started.canvasState.elements = [...started.canvasState.elements, shape("b", 300, 300)];
    await issue(started);
    expect(labels(started)).toEqual(["A", "B"]);
    const b = started.controller.getState().revisions?.[1];

    started.controller.startWithdrawing(b?.id ?? "");
    expect(started.controller.getState().dialog).toMatchObject({ kind: "withdraw" });
    // Nothing happens before the confirmation.
    expect((await started.storage.revisions.listByBoard(started.board.id)).length).toBe(2);
    await started.controller.confirmWithdraw();

    expect(labels(started)).toEqual(["A"]);
    expect(started.calls.strips.at(-1)).toEqual(["A"]);
    expect((await started.storage.trash.list()).map((entry) => entry.kind)).toEqual(["revision"]);
    const a = started.controller.getState().revisions?.[0];
    // The board's "changes since" falls back to Rev A, which the board no longer matches.
    const board = started.calls.boards.at(-1);
    expect(board?.issuedHash).toBe(a?.contentHash);
    expect(board?.issuedHash).not.toBe(board?.draftHash);

    await started.controller.startIssue();
    expect(started.controller.getState().dialog).toMatchObject({ details: { label: "B" } });
    started.controller.closeDialog();

    // The message says where it went and for how long, and Undo brings it back as the latest.
    expect(started.calls.notices.at(-1)).toBe(
      "info: Rev B moved to the Trash. It stays there for 30 days.",
    );
    const undo = started.calls.actions.at(-1);
    expect(undo?.label).toBe("Undo");
    undo?.run();
    await expect.poll(() => labels(started)).toEqual(["A", "B"]);
    expect(await started.storage.trash.list()).toEqual([]);
    expect(started.calls.boards.at(-1)?.issuedHash).toBe(b?.contentHash);
  });

  it("restores a revision into the board: the draft goes to the Trash and the canvas reloads", async () => {
    const started = await start();
    await issue(started);
    started.canvasState.elements = [...started.canvasState.elements, shape("later", 300, 300)];
    const a = started.controller.getState().revisions?.[0];
    const flushedBefore = started.calls.flushed;

    started.controller.startRestoring(a?.id ?? "");
    await started.controller.confirmRestore();

    // What the canvas showed was saved first, and that is the draft in the Trash.
    expect(started.calls.flushed).toBe(flushedBefore + 1);
    const [entry] = await started.storage.trash.list();
    expect(entry?.kind).toBe("draft");
    expect(entry?.draft?.elements.map((element) => element.id)).toContain("later");
    const draft = await started.storage.drafts.get(started.board.id);
    expect(draft?.elements.map((element) => element.id)).not.toContain("later");
    expect(started.calls.reloaded).toBe(1);
    // The history stays, and the next label continues it.
    expect(labels(started)).toEqual(["A"]);
    expect(started.calls.boards.at(-1)?.draftHash).toBe(a?.contentHash);
  });

  it("opens a revision as a new board with no history", async () => {
    const started = await start();
    await issue(started);
    const a = started.controller.getState().revisions?.[0];
    await started.controller.openAsNewBoard(a?.id ?? "");

    const [newId] = started.calls.opened;
    expect(newId).toBeDefined();
    expect(newId).not.toBe(started.board.id);
    const board = await started.storage.boards.get(newId ?? "");
    expect(board).toMatchObject({ title: "Inlet manifold (from Rev A)", issuedHash: null });
    expect(await started.storage.revisions.listByBoard(newId ?? "")).toEqual([]);
  });

  it("changes nothing from a window that may not write", async () => {
    const started = await start();
    await issue(started);
    const a = started.controller.getState().revisions?.[0];
    const readOnly = createRevisionsController({
      boardId: started.board.id,
      storage: started.storage,
      canvas: {} as CanvasApi,
      sheets: {
        sceneForIssue: async () => undefined,
        showRevisions: () => undefined,
        getState: () => ({}) as SheetsState,
        subscribe: () => () => undefined,
        startPlacing: () => undefined,
      },
      canWrite: () => false,
      flush: async () => undefined,
      fitSheet: () => undefined,
      onBoardChange: () => undefined,
      reloadDraft: () => undefined,
      openBoard: () => undefined,
      saveFile: () => undefined,
      notify: () => undefined,
    });
    await expect.poll(() => readOnly.getState().revisions?.length).toBe(1);
    readOnly.startDescribing(a?.id ?? "");
    readOnly.startWithdrawing(a?.id ?? "");
    readOnly.startRestoring(a?.id ?? "");
    expect(readOnly.getState().dialog).toBeUndefined();
  });
});

describe("casual export of a board without sheets (OUT-4)", () => {
  const SKETCH = [shape("a", 0, 0), shape("b", 400, 300), shape("far", 5000, 0)];

  it("asks what to export, with a paper for everything and none for no selection", async () => {
    const started = await start({ elements: SKETCH });
    await started.controller.exportCurrent();
    expect(started.controller.getState().dialog).toEqual({
      kind: "casual-export",
      offer: {
        selectedIds: [],
        suggestions: { everything: { size: "A2", orientation: "landscape" }, selection: undefined },
      },
    });
    expect(started.calls.files).toEqual([]);
  });

  it("offers a paper for the selection, of the family last used for a sheet", async () => {
    const started = await start({
      elements: SKETCH,
      paper: { size: "Letter", orientation: "portrait" },
    });
    started.canvasState.selected = ["a"];
    await started.controller.exportCurrent();
    expect(started.controller.getState().dialog).toMatchObject({
      offer: {
        selectedIds: ["a"],
        suggestions: {
          // Content too large for any paper goes on the largest, whatever the family.
          everything: { size: "A2", orientation: "landscape" },
          selection: { size: "Letter", orientation: "landscape" },
        },
      },
    });
  });

  it("says so when the board is empty", async () => {
    const started = await start({ elements: [] });
    await started.controller.exportCurrent();
    expect(started.controller.getState().dialog).toBeUndefined();
    expect(started.calls.notices).toEqual(["info: Draw something or insert a PDF to get started."]);
  });

  it("makes one page of the chosen paper with everything on it, marked DRAFT", async () => {
    const started = await start({ elements: SKETCH });
    await started.controller.exportCurrent();
    await started.controller.exportCasual({
      scope: "everything",
      size: "A4",
      orientation: "portrait",
    });

    const [file] = started.calls.files;
    expect(file?.fileName).toBe("Inlet manifold DRAFT.pdf");
    const facts = await pdfFacts(file?.bytes ?? new ArrayBuffer(0));
    expect(await pageSizes(file?.bytes)).toEqual([{ width: 595.28, height: 841.89 }]);
    expect(facts.texts[0]).toContain("DRAFT");
    // All three shapes were handed to the engine, on a sheet made for the occasion.
    const drawn = started.printing.vectorised.at(-1);
    expect(drawn?.elements.map((element) => element.id)).toEqual(["a", "b", "far"]);
    expect(started.controller.getState().dialog).toBeUndefined();
  });

  it("exports what was selected when the question was asked", async () => {
    const started = await start({ elements: SKETCH });
    started.canvasState.selected = ["b"];
    await started.controller.exportCurrent();
    // The dialog took the selection away from the canvas; the answer still means it.
    started.canvasState.selected = [];
    await started.controller.exportCasual({
      scope: "selection",
      size: "A4",
      orientation: "landscape",
    });

    expect(await pageSizes(started.calls.files[0]?.bytes)).toEqual([
      { width: 841.89, height: 595.28 },
    ]);
    const drawn = started.printing.vectorised.at(-1);
    expect(drawn?.elements.map((element) => element.id)).toEqual(["b"]);
  });

  it("is not a revision: nothing is stored and the board gets no sheet", async () => {
    const started = await start({ elements: SKETCH });
    await started.controller.exportCurrent();
    await started.controller.exportCasual({
      scope: "everything",
      size: "A3",
      orientation: "landscape",
    });

    expect(started.calls.files).toHaveLength(1);
    expect(await started.storage.revisions.listByBoard(started.board.id)).toEqual([]);
    expect(started.canvasState.elements).toEqual(SKETCH);
    expect(started.calls.boards).toEqual([]);
    expect(started.calls.fitted).toBe(0);
  });

  it("works in a window that may only look", async () => {
    const started = await start({ elements: SKETCH, canWrite: false });
    await started.controller.exportCurrent();
    await started.controller.exportCasual({
      scope: "everything",
      size: "A4",
      orientation: "landscape",
    });
    expect(started.calls.files).toHaveLength(1);
  });

  it("can give the board a sheet instead", async () => {
    const started = await start({ elements: SKETCH });
    await started.controller.exportCurrent();
    started.controller.fitFirst();
    expect(started.controller.getState().dialog).toBeUndefined();
    expect(started.calls.fitted).toBe(1);
    expect(started.calls.files).toEqual([]);
  });
});
