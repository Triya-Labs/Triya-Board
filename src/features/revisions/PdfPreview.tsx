import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PDF_PREVIEW_MAX_WIDTH_PX, PDF_PREVIEW_ZOOMS } from "@/core/limits";
import type { OpenedPdf } from "@/pdf";
import { loadPdfReader } from "@/pdf";
import type { PreparedPdf, PreviewPage } from "./controller";
import { previewPixelWidth, zoomStep } from "./previewZoom";

export interface PdfPreviewProps {
  readonly prepared: PreparedPdf;
  /** False while the revision is being stored: the flagged elements cannot be visited then. */
  readonly canLeave: boolean;
  readonly onShowOnCanvas: (elementId: string) => void;
}

type Reading =
  | { readonly status: "opening" }
  | { readonly status: "failed" }
  | { readonly status: "open"; readonly pdf: OpenedPdf };

/** What an element is called in the list of things that cross a sheet's edge. */
export function elementName(type: string): string {
  switch (type) {
    case "rectangle":
      return "A rectangle";
    case "ellipse":
      return "An ellipse";
    case "diamond":
      return "A diamond";
    case "arrow":
      return "An arrow";
    case "line":
      return "A line";
    case "freedraw":
      return "A freehand line";
    case "text":
      return "A text";
    case "image":
      return "A picture";
    default:
      return "A shape";
  }
}

const pointList = (quad: PreviewPage["crossing"][number]["quad"]) =>
  quad.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/**
 * The generated PDF, drawn page by page with pdf.js (REV-2): what is shown is the file that
 * will be stored, not another drawing of the canvas. Elements that cross a sheet's edge are
 * outlined on their page and listed under it, each with a way to it on the canvas (SHT-6).
 *
 * A bar that stays in reach goes from page to page and enlarges the pages. An enlarged page is
 * moved about with a finger, like anything that scrolls. Only the page being looked at is drawn
 * again at the larger size.
 */
export function PdfPreview({ prepared, canLeave, onShowOnCanvas }: PdfPreviewProps) {
  const [reading, setReading] = useState<Reading>({ status: "opening" });
  /** For each page that has been drawn, the zoom it was drawn for. */
  const [drawn, setDrawn] = useState<ReadonlyMap<number, number>>(new Map());
  const [zoom, setZoom] = useState(1);
  const [current, setCurrent] = useState(1);
  const canvases = useRef(new Map<number, HTMLCanvasElement>());
  const sections = useRef(new Map<number, HTMLElement>());
  const views = useRef(new Map<number, HTMLElement>());
  /** pdf.js draws on a canvas one picture at a time: the drawing waits its turn here. */
  const drawing = useRef<Promise<void>>(Promise.resolve());
  /** When a button last chose the page: scrolling there must not choose another. */
  const chosenAt = useRef(0);
  const { bytes } = prepared.pdf;

  useEffect(() => {
    let cancelled = false;
    let opened: OpenedPdf | undefined;
    setReading({ status: "opening" });
    setDrawn(new Map());
    setZoom(1);
    setCurrent(1);
    loadPdfReader()
      .then((reader) => reader.openPdf(bytes))
      .then(
        (pdf) => {
          if (cancelled) void pdf.close();
          else {
            opened = pdf;
            setReading({ status: "open", pdf });
          }
        },
        (error: unknown) => {
          console.error("The PDF could not be shown", error);
          if (!cancelled) setReading({ status: "failed" });
        },
      );
    return () => {
      cancelled = true;
      // The document is closed once nothing is being drawn from it any more.
      const last = drawing.current;
      void last.finally(() => opened?.close());
    };
  }, [bytes]);

  const pdf = reading.status === "open" ? reading.pdf : undefined;
  const pageCount = pdf?.pageCount ?? 0;
  const { pages } = prepared;

  // The pages are drawn one after the other: a page at print resolution is a large picture, and
  // a tablet has room for one of them at a time. The page being looked at comes first.
  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    const order = [current, ...Array.from({ length: pdf.pageCount }, (_, index) => index + 1)];
    const work = async () => {
      for (const number of new Set(order)) {
        if (cancelled) return;
        const canvas = canvases.current.get(number);
        const view = views.current.get(number);
        if (!canvas || !view) continue;
        const pageZoom = number === current ? zoom : 1;
        const shown = Math.min(PDF_PREVIEW_MAX_WIDTH_PX, view.clientWidth || 800);
        const width = previewPixelWidth(shown, devicePixelRatio, pageZoom, pages[number - 1]);
        // Already as sharp as it has to be.
        if (canvas.dataset.drawnWidth === String(width)) continue;
        await pdf.renderPage(number, canvas, width);
        canvas.dataset.drawnWidth = String(width);
        if (!cancelled) setDrawn((before) => new Map(before).set(number, pageZoom));
      }
    };
    const turn = drawing.current.then(work).catch((error: unknown) => {
      console.error("A page of the PDF could not be drawn", error);
      if (!cancelled) setReading({ status: "failed" });
    });
    drawing.current = turn;
    return () => {
      cancelled = true;
    };
  }, [pdf, zoom, current, pages]);

  // The page being looked at is the one that fills most of what is visible.
  useEffect(() => {
    if (!pdf || typeof IntersectionObserver === "undefined") return;
    const visible = new Map<Element, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visible.set(entry.target, entry.isIntersecting ? entry.intersectionRect.height : 0);
        }
        if (performance.now() - chosenAt.current < PAGE_CHOICE_HOLD_MS) return;
        let best: { number: number; height: number } | undefined;
        for (const [number, section] of sections.current) {
          const height = visible.get(section) ?? 0;
          if (height > (best?.height ?? 0)) best = { number, height };
        }
        if (best) setCurrent(best.number);
      },
      { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] },
    );
    for (const section of sections.current.values()) observer.observe(section);
    return () => observer.disconnect();
  }, [pdf]);

  // Zooming keeps the middle of what was in view in the middle.
  const middles = useRef(new Map<number, { x: number; y: number }>());
  const changeZoom = (next: number) => {
    if (next === zoom) return;
    for (const [number, view] of views.current) {
      middles.current.set(number, {
        x: (view.scrollLeft + view.clientWidth / 2) / Math.max(1, view.scrollWidth),
        y: (view.scrollTop + view.clientHeight / 2) / Math.max(1, view.scrollHeight),
      });
    }
    // The pages change size, which moves them about: the page being looked at stays that page.
    chosenAt.current = performance.now();
    setZoom(next);
  };
  const zoomedAt = useRef(zoom);
  useLayoutEffect(() => {
    if (zoomedAt.current === zoom) return;
    zoomedAt.current = zoom;
    for (const [number, view] of views.current) {
      const middle = middles.current.get(number) ?? { x: 0.5, y: 0.5 };
      view.scrollLeft = middle.x * view.scrollWidth - view.clientWidth / 2;
      view.scrollTop = middle.y * view.scrollHeight - view.clientHeight / 2;
    }
    sections.current.get(current)?.scrollIntoView({ block: "start" });
  }, [zoom, current]);

  const goTo = (number: number) => {
    if (number < 1 || number > pageCount) return;
    chosenAt.current = performance.now();
    setCurrent(number);
    sections.current.get(number)?.scrollIntoView({ block: "start" });
  };

  if (reading.status === "failed") {
    return (
      <p className="tb-dialog__warning" role="alert" data-testid="pdf-preview-failed">
        The PDF was made, but it could not be shown here. Cancel and try again.
      </p>
    );
  }

  return (
    <div
      className="tb-preview"
      data-testid="pdf-preview"
      data-page-count={pdf ? pageCount : undefined}
      data-drawn={drawn.size}
      data-zoom={zoom}
      data-current-page={current}
      aria-busy={drawn.size < pageCount || !pdf}
    >
      {pdf ? (
        <div className="tb-preview__bar" role="toolbar" aria-label="The preview">
          <div className="tb-preview__bar-group">
            <button
              type="button"
              className="tb-button tb-preview__tool"
              data-testid="preview-prev-page"
              aria-label="Previous page"
              disabled={current <= 1}
              onClick={() => goTo(current - 1)}
            >
              <Chevron up />
            </button>
            <span className="tb-preview__status" data-testid="preview-page-indicator">
              Page {current} of {pageCount}
            </span>
            <button
              type="button"
              className="tb-button tb-preview__tool"
              data-testid="preview-next-page"
              aria-label="Next page"
              disabled={current >= pageCount}
              onClick={() => goTo(current + 1)}
            >
              <Chevron />
            </button>
          </div>
          <div className="tb-preview__bar-group">
            <button
              type="button"
              className="tb-button tb-preview__tool"
              data-testid="preview-zoom-out"
              aria-label="Zoom out"
              disabled={zoom <= (PDF_PREVIEW_ZOOMS[0] ?? 1)}
              onClick={() => changeZoom(zoomStep(zoom, -1))}
            >
              −
            </button>
            <button
              type="button"
              className="tb-button tb-preview__tool tb-preview__zoom"
              data-testid="preview-zoom-reset"
              aria-label={`Zoom ${Math.round(zoom * 100)} %. Fit the page to the width`}
              disabled={zoom === 1}
              onClick={() => changeZoom(1)}
            >
              {Math.round(zoom * 100)} %
            </button>
            <button
              type="button"
              className="tb-button tb-preview__tool"
              data-testid="preview-zoom-in"
              aria-label="Zoom in"
              disabled={zoom >= (PDF_PREVIEW_ZOOMS.at(-1) ?? 1)}
              onClick={() => changeZoom(zoomStep(zoom, 1))}
            >
              +
            </button>
          </div>
        </div>
      ) : (
        <p className="tb-dialog__hint">Opening the PDF…</p>
      )}
      {Array.from({ length: pageCount }, (_, index) => {
        const number = index + 1;
        const page = pages[index];
        return (
          <section
            key={number}
            ref={(element) => {
              if (element) sections.current.set(number, element);
              else sections.current.delete(number);
            }}
            className="tb-preview__page"
            data-testid="preview-page"
          >
            <h3>
              Page {number} of {pageCount}
              {page?.paper ? ` · ${page.paper}` : ""}
            </h3>
            <div
              ref={(element) => {
                if (element) views.current.set(number, element);
                else views.current.delete(number);
              }}
              className="tb-preview__view"
              data-testid="preview-view"
              data-zoomed={zoom > 1}
            >
              <div
                className="tb-preview__paper"
                style={{
                  width: `${zoom * 100}%`,
                  aspectRatio: page ? `${page.widthPt} / ${page.heightPt}` : "1",
                }}
              >
                <canvas
                  ref={(element) => {
                    if (element) canvases.current.set(number, element);
                    else canvases.current.delete(number);
                  }}
                  data-testid="preview-canvas"
                  data-drawn={drawn.has(number)}
                  data-drawn-zoom={drawn.get(number)}
                />
                {page && page.crossing.length > 0 ? (
                  <svg
                    className="tb-preview__flags"
                    viewBox={`0 0 ${page.widthPt} ${page.heightPt}`}
                    aria-hidden="true"
                    focusable="false"
                  >
                    {page.crossing.map((flag) => (
                      <polygon
                        key={flag.elementId}
                        points={pointList(flag.quad)}
                        data-testid="crossing-flag"
                      />
                    ))}
                  </svg>
                ) : null}
              </div>
            </div>
            {page && page.crossing.length > 0 ? (
              <ul className="tb-preview__crossing" data-testid="crossing-list">
                {page.crossing.map((flag) => (
                  <li key={flag.elementId} data-testid="crossing-item" data-type={flag.type}>
                    <span>
                      {elementName(flag.type)} crosses the edge of this sheet and is cut off there.
                    </span>
                    <button
                      type="button"
                      className="tb-button"
                      data-testid="crossing-show"
                      disabled={!canLeave}
                      onClick={() => onShowOnCanvas(flag.elementId)}
                    >
                      Show on canvas
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

/** After a button chose the page, what scrolls into view does not choose another for this long. */
const PAGE_CHOICE_HOLD_MS = 400;

/** An arrowhead pointing down, or up. Decoration: the button says what it does. */
function Chevron({ up = false }: { readonly up?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path
        d={up ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
