import "./insert.css";
import type { CSSProperties, DragEvent, PointerEvent as ReactPointerEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { INSERT_THUMBNAIL_WIDTH_PX, PDF_PREVIEW_MAX_PIXELS } from "@/core/limits";
import type { InsertMode, PageRegion } from "@/core/pdfInsert";
import { formatBytes, isLargePage, parseInsertMode } from "@/core/pdfInsert";
import type { Rect, Size } from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
import type { SheetsController } from "@/features/sheets";
import type { OpenedPdf } from "@/pdf";
import { loadPdfReader } from "@/pdf";
import { storageGate } from "@/storage";
import { Dialog } from "@/ui/Dialog";
import { RadioGroup } from "@/ui/kit/RadioGroup";
import { showNotice } from "@/ui/noticeStore";
import { showStorageFull } from "@/ui/storageFullStore";
import type { InsertResult } from "./insertPages";
import { insertPages } from "./insertPages";
import { chosenCount, placementSummary } from "./summary";

/** Where the last insert mode is remembered (IN-4). */
export interface InsertModeStore {
  load(): Promise<unknown>;
  save(mode: InsertMode): Promise<void>;
}

export interface InsertPdfDialogProps {
  readonly canvas: CanvasApi;
  readonly sheets: SheetsController;
  readonly modes: InsertModeStore;
  readonly onClose: () => void;
}

/** The PDF that is open in the dialog. */
interface OpenDocument {
  readonly name: string;
  readonly pdf: OpenedPdf;
  /** Every page's size in points, page 1 first. */
  readonly pages: readonly Size[];
}

type Step =
  | { readonly kind: "pick"; readonly problem?: string }
  | { readonly kind: "opening" }
  | { readonly kind: "pages" }
  | { readonly kind: "crop"; readonly pageNumber: number }
  | { readonly kind: "inserting"; readonly done: number; readonly total: number };

const MODES: readonly {
  readonly mode: InsertMode;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    mode: "reference",
    label: "Reference image",
    hint: "Pictures in the middle of the view, to move and scale like any picture.",
  },
  {
    mode: "background",
    label: "Sheet background",
    hint: "A new sheet for each page, at the page's own size, with the page locked behind it to mark up.",
  },
];

const PROBLEMS = {
  password:
    "This PDF is protected with a password. Save a copy without the password, then choose that.",
  damaged: "This file could not be read as a PDF. It may be damaged, or not a PDF at all.",
  other: "This PDF could not be opened.",
} as const;

const isPdfFile = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The message after an insert, with the size of what was stored (IN-5). */
export function resultMessage(result: InsertResult): string {
  const what = plural(result.count, result.mode === "reference" ? "page" : "sheet");
  const one = result.count === 1;
  const how =
    result.mode === "reference"
      ? one
        ? " as a reference image"
        : " as reference images"
      : one
        ? " from a PDF page"
        : " from PDF pages";
  const soft =
    result.softPages.length > 0
      ? ` Small text may be soft on ${result.softPages.length === 1 ? "page" : "pages"} ${result.softPages.join(", ")}: crop a region to read it.`
      : "";
  return `Inserted ${what}${how} (${formatBytes(result.bytes)} of pictures).${soft}`;
}

/**
 * "Insert PDF pages" (IN-1 … IN-7): choose a PDF, pick pages from their thumbnails or crop a
 * region of one, choose how they go on the board, and insert. Everything happens on the device;
 * the PDF itself is not kept (PRD non-goal), only the pictures of what was inserted.
 */
export function InsertPdfDialog({ canvas, sheets, modes, onClose }: InsertPdfDialogProps) {
  const [step, setStep] = useState<Step>({ kind: "pick" });
  const [document, setDocument] = useState<OpenDocument>();
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [mode, setMode] = useState<InsertMode>();
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const closed = useRef(false);

  // The last mode is read once, when the dialog opens (IN-4).
  const modeStore = useRef(modes);
  useEffect(() => {
    modeStore.current.load().then(
      (stored) => setMode((current) => current ?? parseInsertMode(stored)),
      () => setMode((current) => current ?? parseInsertMode(undefined)),
    );
  }, []);

  // The document is let go when another is chosen and when the dialog closes.
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);
  useEffect(() => {
    if (!document) return;
    return () => void document.pdf.close();
  }, [document]);

  const chooseMode = (next: InsertMode) => {
    setMode(next);
    modeStore.current.save(next).catch((error: unknown) => {
      console.error("The insert mode could not be remembered", error);
    });
  };

  const openFile = useCallback(async (file: File) => {
    setStep({ kind: "opening" });
    setDocument(undefined);
    setSelected(new Set());
    try {
      const reader = await loadPdfReader();
      let pdf: OpenedPdf;
      try {
        pdf = await reader.openPdf(await file.arrayBuffer(), { foreign: true });
      } catch (error) {
        const problem = error instanceof reader.PdfOpenError ? error.problem : "other";
        if (problem === "other") console.error("The PDF could not be opened", error);
        if (!closed.current) setStep({ kind: "pick", problem: PROBLEMS[problem] });
        return;
      }
      const pages: Size[] = [];
      for (let page = 1; page <= pdf.pageCount; page += 1) pages.push(await pdf.pageSize(page));
      if (closed.current) {
        void pdf.close();
        return;
      }
      setDocument({ name: file.name, pdf, pages });
      // A document of one page has nothing to choose between.
      setSelected(new Set(pages.length === 1 ? [1] : []));
      setStep({ kind: "pages" });
    } catch (error) {
      console.error("The PDF could not be opened", error);
      if (!closed.current) setStep({ kind: "pick", problem: PROBLEMS.other });
    }
  }, []);

  const takeFiles = (files: FileList | null) => {
    const file = files ? [...files].find(isPdfFile) : undefined;
    if (file) void openFile(file);
    else if (files && files.length > 0) setStep({ kind: "pick", problem: PROBLEMS.damaged });
  };

  const insert = async (regions: readonly PageRegion[]) => {
    if (!document || !mode || regions.length === 0) return;
    const gate = await storageGate("pdf-insert");
    if (!gate.allowed) {
      showStorageFull(gate.message);
      onClose();
      return;
    }
    setStep({ kind: "inserting", done: 0, total: regions.length });
    try {
      const result = await insertPages({
        pdf: document.pdf,
        regions,
        mode,
        canvas,
        sheets,
        onProgress: (done, total) => {
          if (!closed.current) setStep({ kind: "inserting", done, total });
        },
      });
      showNotice("info", resultMessage(result));
      onClose();
    } catch (error) {
      console.error("The pages could not be inserted", error);
      showNotice("error", "The pages could not be inserted. Try fewer pages, or crop a region.");
      if (!closed.current) setStep({ kind: "pages" });
    }
  };

  const selectedRegions = (): PageRegion[] =>
    document
      ? [...selected]
          .sort((a, b) => a - b)
          .flatMap((pageNumber) => {
            const page = document.pages[pageNumber - 1];
            return page ? [{ pageNumber, page }] : [];
          })
      : [];

  const largeSelected = document
    ? [...selected].filter((n) => {
        const page = document.pages[n - 1];
        return page !== undefined && isLargePage(page);
      })
    : [];

  const sheetsOnBoard = useSyncExternalStore(
    sheets.subscribe,
    () => sheets.getState().sheets.length,
  );
  const summary = placementSummary(selected.size, mode, sheetsOnBoard);
  const busy = step.kind === "inserting" || step.kind === "opening";
  const cropping = step.kind === "crop" ? step.pageNumber : undefined;

  return (
    <Dialog
      heading="Insert PDF pages"
      testId="insert-pdf-dialog"
      wide={document !== undefined}
      onSubmit={() => {
        if (step.kind === "pages") void insert(selectedRegions());
      }}
      onCancel={() => {
        if (step.kind === "crop") setStep({ kind: "pages" });
        else if (!busy) onClose();
      }}
    >
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        className="tb-visually-hidden"
        data-testid="insert-file"
        tabIndex={-1}
        onChange={(event) => {
          takeFiles(event.target.files);
          event.target.value = "";
        }}
      />
      {document === undefined || step.kind === "opening" || step.kind === "pick" ? (
        <section
          aria-label="Drop a PDF here"
          className={dragging ? "tb-insert__drop tb-insert__drop--over" : "tb-insert__drop"}
          data-testid="insert-drop"
          onDragOver={(event: DragEvent) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event: DragEvent) => {
            event.preventDefault();
            setDragging(false);
            takeFiles(event.dataTransfer.files);
          }}
        >
          {step.kind === "opening" ? (
            <p role="status">Opening the PDF…</p>
          ) : (
            <>
              <p>Drop a PDF here, or choose one. It is read on this device and never sent.</p>
              <button
                type="button"
                className="tb-button tb-button--primary"
                data-testid="insert-choose"
                data-autofocus
                onClick={() => fileInput.current?.click()}
              >
                Choose a PDF…
              </button>
            </>
          )}
          {step.kind === "pick" && step.problem ? (
            <p className="tb-dialog__warning" role="alert" data-testid="insert-problem">
              {step.problem}
            </p>
          ) : null}
        </section>
      ) : cropping !== undefined ? (
        <CropView
          pdf={document.pdf}
          pageNumber={cropping}
          page={document.pages[cropping - 1] ?? { width: 1, height: 1 }}
          onBack={() => setStep({ kind: "pages" })}
          onInsert={(crop) => {
            const page = document.pages[cropping - 1];
            if (page) void insert([{ pageNumber: cropping, page, crop }]);
          }}
          busy={busy}
          modeLabel={MODES.find((option) => option.mode === mode)?.label ?? ""}
        />
      ) : (
        <PageGrid
          document={document}
          selected={selected}
          disabled={busy}
          onToggle={(pageNumber) =>
            setSelected((current) => {
              const next = new Set(current);
              if (next.has(pageNumber)) next.delete(pageNumber);
              else next.add(pageNumber);
              return next;
            })
          }
          onCrop={(pageNumber) => setStep({ kind: "crop", pageNumber })}
          onSelectAll={(all) =>
            setSelected(new Set(all ? document.pages.map((_, index) => index + 1) : []))
          }
        />
      )}

      {document !== undefined && cropping === undefined ? (
        <div className="tb-insert__modes">
          <RadioGroup<InsertMode>
            label="Put the pages on the board as"
            look="list"
            value={mode ?? null}
            options={MODES.map((option) => ({
              value: option.mode,
              label: option.label,
              detail: option.hint,
              testId: `insert-mode-${option.mode}`,
              disabled: busy || mode === undefined,
            }))}
            onChange={chooseMode}
          />
        </div>
      ) : null}

      {document !== undefined && cropping === undefined && summary ? (
        <p className="tb-insert__summary" data-testid="insert-summary">
          {summary}
        </p>
      ) : null}

      {cropping === undefined && largeSelected.length > 0 ? (
        <p className="tb-dialog__warning" data-testid="insert-soft-warning">
          {largeSelected.length === 1 ? "Page" : "Pages"}{" "}
          {largeSelected.sort((a, b) => a - b).join(", ")}{" "}
          {largeSelected.length === 1 ? "is" : "are"} A2 or larger, so small text may be soft. To
          read small text, crop the part you need instead.
        </p>
      ) : null}

      {step.kind === "inserting" ? (
        <p role="status" data-testid="insert-progress">
          Inserting {step.total === 1 ? "the page" : `page ${step.done} of ${step.total}`}…
        </p>
      ) : null}

      {cropping === undefined ? (
        <div className="tb-dialog__actions">
          {document ? (
            <button
              type="button"
              className="tb-button"
              data-testid="insert-other-file"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              Another PDF…
            </button>
          ) : null}
          <button
            type="button"
            className="tb-button"
            data-testid="insert-cancel"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          {document ? (
            <button
              type="submit"
              className="tb-button tb-button--primary"
              data-testid="insert-confirm"
              disabled={busy || selected.size === 0 || mode === undefined}
            >
              {selected.size === 0 ? "Insert" : `Insert ${plural(selected.size, "page")}`}
            </button>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Thumbnails
// ---------------------------------------------------------------------------------------------

interface PageGridProps {
  readonly document: OpenDocument;
  readonly selected: ReadonlySet<number>;
  readonly disabled: boolean;
  readonly onToggle: (pageNumber: number) => void;
  readonly onCrop: (pageNumber: number) => void;
  readonly onSelectAll: (all: boolean) => void;
}

/**
 * Draws thumbnails one at a time, and only those that come into view: a document of a hundred
 * pages does not draw a hundred pages before the first one shows.
 */
function useThumbnailQueue(pdf: OpenedPdf) {
  return useMemo(() => {
    let chain = Promise.resolve();
    let stopped = false;
    return {
      draw(pageNumber: number, canvas: HTMLCanvasElement, width: number) {
        chain = chain.then(async () => {
          if (stopped || !canvas.isConnected) return;
          try {
            await pdf.renderPage(pageNumber, canvas, width);
          } catch (error) {
            if (!stopped) console.error(`Page ${pageNumber} could not be drawn`, error);
          }
        });
      },
      stop() {
        stopped = true;
      },
    };
  }, [pdf]);
}

function PageGrid({ document, selected, disabled, onToggle, onCrop, onSelectAll }: PageGridProps) {
  const queue = useThumbnailQueue(document.pdf);
  useEffect(() => () => queue.stop(), [queue]);
  const count = document.pages.length;
  const all = selected.size === count;
  return (
    <div className="tb-insert__pages">
      <div className="tb-insert__pages-header">
        <p>
          <strong>{document.name}</strong>, {plural(count, "page")}. Tap pages to choose them, or
          crop a region of one. It is read on this device and never sent.
          <span className="tb-insert__count" role="status" data-testid="insert-count">
            {chosenCount(selected.size, count)}
          </span>
        </p>
        {count > 1 ? (
          <button
            type="button"
            className="tb-button tb-button--quiet"
            data-testid="insert-select-all"
            disabled={disabled}
            onClick={() => onSelectAll(!all)}
          >
            {all ? "Choose none" : "Choose all"}
          </button>
        ) : null}
      </div>
      <ul className="tb-insert__grid" data-testid="insert-pages">
        {document.pages.map((page, index) => {
          const pageNumber = index + 1;
          return (
            <li key={pageNumber} className="tb-insert__tile">
              <button
                type="button"
                className="tb-insert__thumb"
                aria-pressed={selected.has(pageNumber)}
                aria-label={`Page ${pageNumber}`}
                data-testid={`insert-page-${pageNumber}`}
                disabled={disabled}
                onClick={() => onToggle(pageNumber)}
              >
                <Thumbnail
                  pageNumber={pageNumber}
                  page={page}
                  draw={(canvas, width) => queue.draw(pageNumber, canvas, width)}
                />
                <span className="tb-insert__thumb-label">Page {pageNumber}</span>
              </button>
              <button
                type="button"
                className="tb-button tb-insert__crop-button"
                data-testid={`insert-crop-${pageNumber}`}
                aria-label={`Crop a region of page ${pageNumber}`}
                disabled={disabled}
                onClick={() => onCrop(pageNumber)}
              >
                Crop…
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Thumbnail({
  pageNumber,
  page,
  draw,
}: {
  readonly pageNumber: number;
  readonly page: Size;
  readonly draw: (canvas: HTMLCanvasElement, width: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const width = Math.round(INSERT_THUMBNAIL_WIDTH_PX * Math.min(2, window.devicePixelRatio || 1));
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      drawRef.current(element, width);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      // A thumbnail's pixels are given back when it goes.
      element.width = 0;
      element.height = 0;
    };
  }, []);
  return (
    <canvas
      ref={canvas}
      className="tb-insert__thumb-canvas"
      data-testid={`insert-thumb-${pageNumber}`}
      style={{ aspectRatio: `${page.width} / ${page.height}` }}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// Crop
// ---------------------------------------------------------------------------------------------

interface CropViewProps {
  readonly pdf: OpenedPdf;
  readonly pageNumber: number;
  readonly page: Size;
  readonly busy: boolean;
  readonly modeLabel: string;
  readonly onBack: () => void;
  readonly onInsert: (crop: Rect) => void;
}

/** A region smaller than this, in points, is a tap rather than a region. */
const MIN_REGION_PT = 8;

/**
 * One page drawn large, on which a region is drawn by mouse, finger or pencil (IN-6). Only that
 * region is inserted, drawn at the sharpness its own area allows.
 */
function CropView({ pdf, pageNumber, page, busy, modeLabel, onBack, onInsert }: CropViewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(false);
  /** The region in fractions of the page: x, y, width, height from 0 to 1. */
  const [region, setRegion] = useState<Rect>();
  const start = useRef<{ x: number; y: number; pointer: number }>(undefined);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let cancelled = false;
    const shownWidth = element.getBoundingClientRect().width || 800;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    // Sharp on the screen, but never a canvas over the budget iPad Safari draws.
    const budgetWidth = Math.sqrt((PDF_PREVIEW_MAX_PIXELS * page.width) / page.height);
    const width = Math.floor(Math.min(shownWidth * ratio, budgetWidth));
    pdf.renderPage(pageNumber, element, width).then(
      () => {
        if (!cancelled) setDrawn(true);
      },
      (error: unknown) => console.error(`Page ${pageNumber} could not be drawn`, error),
    );
    return () => {
      cancelled = true;
      element.width = 0;
      element.height = 0;
    };
  }, [pdf, pageNumber, page]);

  const fractionAt = (event: ReactPointerEvent) => {
    const box = surface.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return undefined;
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    return {
      x: clamp((event.clientX - box.left) / box.width),
      y: clamp((event.clientY - box.top) / box.height),
    };
  };
  const follow = (event: ReactPointerEvent) => {
    const from = start.current;
    const at = fractionAt(event);
    if (!from || !at || event.pointerId !== from.pointer) return;
    setRegion({
      x: Math.min(from.x, at.x),
      y: Math.min(from.y, at.y),
      width: Math.abs(at.x - from.x),
      height: Math.abs(at.y - from.y),
    });
  };

  const regionPt: Rect | undefined = region && {
    x: region.x * page.width,
    y: region.y * page.height,
    width: region.width * page.width,
    height: region.height * page.height,
  };
  const usable =
    regionPt !== undefined && regionPt.width >= MIN_REGION_PT && regionPt.height >= MIN_REGION_PT;

  return (
    <div className="tb-insert__crop" data-testid="insert-crop-view">
      <p>Page {pageNumber}. Drag over the part you need: only that goes in, at full sharpness.</p>
      <div className="tb-insert__crop-scroll">
        <div
          ref={surface}
          className="tb-insert__crop-surface"
          data-testid="insert-crop-surface"
          data-page-width-pt={page.width}
          data-page-height-pt={page.height}
          style={
            {
              aspectRatio: `${page.width} / ${page.height}`,
              "--tb-page-ratio": page.width / page.height,
            } as CSSProperties
          }
          onPointerDown={(event) => {
            if (busy) return;
            const at = fractionAt(event);
            if (!at) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            start.current = { ...at, pointer: event.pointerId };
            setRegion({ ...at, width: 0, height: 0 });
          }}
          onPointerMove={follow}
          onPointerUp={(event) => {
            follow(event);
            start.current = undefined;
          }}
          onPointerCancel={() => {
            start.current = undefined;
          }}
        >
          <canvas
            ref={canvas}
            className="tb-insert__crop-canvas"
            data-testid="insert-crop-canvas"
            data-drawn={drawn}
          />
          {region ? (
            <div
              className="tb-insert__region"
              data-testid="insert-region"
              style={{
                left: `${region.x * 100}%`,
                top: `${region.y * 100}%`,
                width: `${region.width * 100}%`,
                height: `${region.height * 100}%`,
              }}
            />
          ) : null}
        </div>
      </div>
      <div className="tb-dialog__actions">
        <button
          type="button"
          className="tb-button"
          data-testid="insert-crop-back"
          disabled={busy}
          onClick={onBack}
        >
          Back to pages
        </button>
        <button
          type="button"
          className="tb-button tb-button--primary"
          data-testid="insert-crop-confirm"
          disabled={busy || !usable}
          onClick={() => {
            if (regionPt && usable) onInsert(regionPt);
          }}
        >
          Insert region as {modeLabel.toLowerCase()}
        </button>
      </div>
    </div>
  );
}
