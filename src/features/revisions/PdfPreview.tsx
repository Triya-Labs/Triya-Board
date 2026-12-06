import { useEffect, useRef, useState } from "react";
import { PDF_PREVIEW_MAX_WIDTH_PX } from "@/core/limits";
import type { OpenedPdf } from "@/pdf";
import { loadPdfReader } from "@/pdf";
import type { PreparedIssue, PreviewPage } from "./controller";

export interface PdfPreviewProps {
  readonly prepared: PreparedIssue;
  /** False while the revision is being stored: the flagged elements cannot be visited then. */
  readonly canLeave: boolean;
  readonly onShowOnCanvas: (elementId: string) => void;
}

type Reading =
  | { readonly status: "opening" }
  | { readonly status: "failed" }
  | { readonly status: "open"; readonly pdf: OpenedPdf };

/** What an element is called in the list of things that cross a sheet's edge. */
function elementName(type: string): string {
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
 */
export function PdfPreview({ prepared, canLeave, onShowOnCanvas }: PdfPreviewProps) {
  const [reading, setReading] = useState<Reading>({ status: "opening" });
  const [drawn, setDrawn] = useState(0);
  const canvases = useRef(new Map<number, HTMLCanvasElement>());
  const { bytes } = prepared.pdf;

  useEffect(() => {
    let cancelled = false;
    let opened: OpenedPdf | undefined;
    setReading({ status: "opening" });
    setDrawn(0);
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
      void opened?.close();
    };
  }, [bytes]);

  const pdf = reading.status === "open" ? reading.pdf : undefined;
  const pageCount = pdf?.pageCount ?? 0;

  // The pages are drawn one after the other: a page at print resolution is a large picture, and
  // a tablet has room for one of them at a time.
  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    (async () => {
      for (let number = 1; number <= pdf.pageCount && !cancelled; number += 1) {
        const canvas = canvases.current.get(number);
        if (!canvas) continue;
        const shown = Math.min(PDF_PREVIEW_MAX_WIDTH_PX, canvas.parentElement?.clientWidth ?? 800);
        await pdf.renderPage(number, canvas, Math.round(shown * Math.min(devicePixelRatio, 2)));
        if (!cancelled) setDrawn(number);
      }
    })().catch((error: unknown) => {
      console.error("A page of the PDF could not be drawn", error);
      if (!cancelled) setReading({ status: "failed" });
    });
    return () => {
      cancelled = true;
    };
  }, [pdf]);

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
      data-drawn={drawn}
      aria-busy={drawn < pageCount || !pdf}
    >
      {pdf ? null : <p className="tb-dialog__hint">Opening the PDF…</p>}
      {Array.from({ length: pageCount }, (_, index) => {
        const number = index + 1;
        const page = prepared.pages[index];
        return (
          <section key={number} className="tb-preview__page" data-testid="preview-page">
            <h3>
              Page {number} of {pageCount}
              {page?.paper ? ` · ${page.paper}` : ""}
            </h3>
            <div
              className="tb-preview__paper"
              style={
                page ? { aspectRatio: `${page.widthPt} / ${page.heightPt}` } : { aspectRatio: "1" }
              }
            >
              <canvas
                ref={(element) => {
                  if (element) canvases.current.set(number, element);
                  else canvases.current.delete(number);
                }}
                data-testid="preview-canvas"
                data-drawn={drawn >= number}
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
