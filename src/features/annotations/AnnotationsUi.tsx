import "./annotations.css";
import type { ReactNode } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Point } from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
import type { AnnotationKind } from "@/smart/annotations";
import { revisionCloudShape } from "@/smart/annotations";
import { Tooltip } from "@/ui/kit/Tooltip";
import type { AidsStore, AnnotationsController, Gesture } from "./controller";
import { ANNOTATION_KINDS, createAnnotationsController } from "./controller";

/** Where the grid and snap toggles are kept: the device's settings. */
export interface AnnotationSettings {
  get(key: "gridMode" | "snapMode"): Promise<boolean | undefined>;
  set(key: "gridMode" | "snapMode", value: boolean): Promise<void>;
}

export interface AnnotationsUiProps {
  readonly controller: AnnotationsController;
  readonly canvas: CanvasApi;
  readonly readOnly: boolean;
}

const LABELS: Readonly<Record<AnnotationKind, string>> = {
  dimension: "Dimension line",
  leader: "Leader",
  revcloud: "Revision cloud",
  balloon: "Numbered balloon",
};

const SHORTCUT_LETTERS: Readonly<Record<AnnotationKind, string>> = {
  dimension: "D",
  leader: "L",
  revcloud: "C",
  balloon: "B",
};

/** The first step, in the tool's tooltip (UI-7). */
const FIRST_STEPS: Readonly<Record<AnnotationKind, string>> = {
  dimension: "Drag from the first point to the second",
  leader: "Drag from the point to where the note goes",
  revcloud: "Drag around what changed",
  balloon: "Tap where the balloon goes",
};

/** The line above the bottom row while a tool is active (UI-7). */
const INSTRUCTIONS: Readonly<Record<AnnotationKind, string>> = {
  dimension:
    "Drag from the first point to the second, then type the value; this sketch is not to scale. Esc to cancel",
  leader: "Drag from the point to where the note goes, then type the note. Esc to cancel",
  revcloud: "Drag around what changed to draw a cloud. Esc to cancel",
  balloon: "Tap where the balloon goes; it takes the next free number. Esc to cancel",
};

/** Drawn on the grid of Excalidraw's own tool icons: 24 units shown at 20 px, 1.5 strokes. */
const svg = (children: ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    aria-hidden="true"
    focusable="false"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

const ICONS: Readonly<Record<AnnotationKind | "renumber", ReactNode>> = {
  dimension: svg(
    <path d="M3 6v12M21 6v12M4 12h16M4 12l3-2.5M4 12l3 2.5M20 12l-3-2.5M20 12l-3 2.5" />,
  ),
  leader: svg(
    <>
      <path d="M4 20l9-9h7M4 20l1-4M4 20l4-1" />
      <path d="M14 7h6" />
    </>,
  ),
  revcloud: svg(
    <path d="M5 9a2 2 0 0 1 4-1 2 2 0 0 1 4 0 2 2 0 0 1 4 0 2 2 0 0 1 2 3.5 2 2 0 0 1-2 3.5 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4-1 2 2 0 0 1 0-5z" />,
  ),
  balloon: svg(
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M11 9.5l1.5-1.5v8" />
    </>,
  ),
  renumber: svg(
    <>
      <circle cx="7" cy="12" r="3.5" />
      <circle cx="17" cy="12" r="3.5" />
      <path d="M10.5 12h3" />
      <path d="M3 20h18" />
    </>,
  ),
};

/** The arrowhead the preview draws: two short strokes back from the tip. */
function head(context: CanvasRenderingContext2D, tip: Point, from: Point, size: number): void {
  const angle = Math.atan2(from[1] - tip[1], from[0] - tip[0]);
  for (const turn of [-0.45, 0.45]) {
    context.moveTo(tip[0], tip[1]);
    context.lineTo(tip[0] + size * Math.cos(angle + turn), tip[1] + size * Math.sin(angle + turn));
  }
}

/** Draws the annotation being drawn, in scene units on a canvas already set to the view. */
function drawGesture(context: CanvasRenderingContext2D, gesture: Gesture, zoom: number): void {
  const { kind, start, end } = gesture;
  const size = 10;
  context.beginPath();
  switch (kind) {
    case "dimension":
      context.moveTo(start[0], start[1]);
      context.lineTo(end[0], end[1]);
      head(context, start, end, size);
      head(context, end, start, size);
      break;
    case "leader":
      context.moveTo(start[0], start[1]);
      context.lineTo(end[0], end[1]);
      head(context, start, end, size);
      break;
    case "revcloud": {
      const rect = {
        x: Math.min(start[0], end[0]),
        y: Math.min(start[1], end[1]),
        width: Math.abs(end[0] - start[0]),
        height: Math.abs(end[1] - start[1]),
      };
      const shape = revisionCloudShape(rect);
      shape.points.forEach(([x, y], index) => {
        if (index === 0) context.moveTo(shape.x + x, shape.y + y);
        else context.lineTo(shape.x + x, shape.y + y);
      });
      break;
    }
    case "balloon":
      context.arc(start[0], start[1], 20, 0, Math.PI * 2);
      break;
  }
  context.lineWidth = Math.max(1, 1.5 / zoom) * (kind === "revcloud" ? 2 : 1);
  context.stroke();
}

/** The size of the mark on a key point a line's end has caught on, in CSS pixels. */
const MARK_PX = 10;

/**
 * Marks the key point a line's end has caught on (ANN-2): a small square with a cross, as CAD
 * programs mark an end point, in Excalidraw's snap colour. In scene units on a canvas already
 * set to the view.
 */
function drawMark(
  context: CanvasRenderingContext2D,
  point: Point,
  zoom: number,
  colour: string,
): void {
  const half = MARK_PX / 2 / zoom;
  const [x, y] = point;
  context.save();
  context.strokeStyle = colour;
  context.lineWidth = 1.5 / zoom;
  context.beginPath();
  context.rect(x - half, y - half, half * 2, half * 2);
  context.moveTo(x - half, y - half);
  context.lineTo(x + half, y + half);
  context.moveTo(x + half, y - half);
  context.lineTo(x - half, y + half);
  context.stroke();
  context.restore();
}

/**
 * The preview of the annotation being drawn: Excalidraw draws nothing for a custom tool. It also
 * marks the key point the end of a line, an arrow or an annotation has caught on with Snap on.
 */
function AnnotationPreview({
  controller,
  canvas,
}: {
  readonly controller: AnnotationsController;
  readonly canvas: CanvasApi;
}) {
  const element = useRef<HTMLCanvasElement>(null);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const target = element.current;
    if (!target) return;
    let frame = 0;
    let painted = false;
    const draw = () => {
      frame = 0;
      const gesture = controller.getGesture();
      const mark = gesture?.caught ?? canvas.drawingMark();
      if (!gesture && !mark && !painted) return;
      const ratio = window.devicePixelRatio || 1;
      const width = Math.round(target.clientWidth * ratio);
      const height = Math.round(target.clientHeight * ratio);
      if (target.width !== width || target.height !== height) {
        target.width = width;
        target.height = height;
      }
      const context = target.getContext("2d");
      if (!context) return;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, width, height);
      painted = gesture !== undefined || mark !== undefined;
      target.dataset.drawing = gesture?.kind ?? "";
      target.dataset.mark = mark ? `${mark[0]},${mark[1]}` : "";
      if (!painted) return;
      const view = canvas.getAppState();
      setDark(view.theme === "dark");
      const zoom = view.zoom.value;
      const scale = ratio * zoom;
      context.setTransform(scale, 0, 0, scale, view.scrollX * scale, view.scrollY * scale);
      context.strokeStyle = view.currentItemStrokeColor;
      context.lineCap = "round";
      if (gesture) drawGesture(context, gesture, zoom);
      if (mark) {
        const colour = getComputedStyle(target).getPropertyValue("--tb-snap-mark").trim();
        drawMark(context, mark, zoom, colour || view.currentItemStrokeColor);
      }
    };
    const request = () => {
      if (frame === 0) frame = requestAnimationFrame(draw);
    };
    const stop = controller.onGesture(request);
    const stopMarks = canvas.onDrawingMark(request);
    return () => {
      stop();
      stopMarks();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [controller, canvas]);

  return (
    <canvas
      ref={element}
      className={`tb-annotation-preview${dark ? " tb-annotation-preview--dark" : ""}`}
      data-testid="annotation-preview"
    />
  );
}

/**
 * The annotation controller of a board (ANN-1, ANN-2), with the grid and snap toggles remembered
 * in the device's settings once storage is open (undefined until then). Dispose it with the
 * canvas.
 */
export function openAnnotations({
  canvas,
  canWrite,
  settings,
}: {
  readonly canvas: CanvasApi;
  readonly canWrite: () => boolean;
  readonly settings: AnnotationSettings | undefined;
}): AnnotationsController {
  const aids: AidsStore | undefined = settings && {
    load: async () => {
      const [grid, snap] = await Promise.all([settings.get("gridMode"), settings.get("snapMode")]);
      return {
        ...(grid === undefined ? {} : { grid }),
        ...(snap === undefined ? {} : { snap }),
      };
    },
    save: (next) => {
      void Promise.all([settings.set("gridMode", next.grid), settings.set("snapMode", next.snap)]);
    },
  };
  return createAnnotationsController({ canvas, canWrite, aids });
}

/**
 * The annotation tools on the canvas (ANN-1, UI-7): the rail of four tools, the line that says
 * what to do while one is active, "Renumber balloons" beside the rail, and the preview of what
 * is being drawn. The rail is hidden in a read-only window. The grid and snap switches are in
 * the editor's view group (UI-6).
 */
export function AnnotationsUi({ controller, canvas, readOnly }: AnnotationsUiProps) {
  return (
    <>
      <AnnotationPreview controller={controller} canvas={canvas} />
      {readOnly ? null : <ToolRail controller={controller} />}
    </>
  );
}

function ToolRail({ controller }: { readonly controller: AnnotationsController }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  if (state.dockOver) return null;
  const offerRenumber = state.tool === "balloon" || state.balloonSelected;
  const changes = state.renumberChanges;
  return (
    <>
      <div
        className="tb-annotations"
        role="toolbar"
        aria-label="Annotations"
        aria-orientation="vertical"
        data-testid="annotation-tools"
      >
        {ANNOTATION_KINDS.map((kind) => (
          <span key={kind} className="tb-annotations__slot">
            <Tooltip
              text={`${LABELS[kind]}. ${FIRST_STEPS[kind]}`}
              shortcut={`Shift+${SHORTCUT_LETTERS[kind]}`}
            >
              <button
                type="button"
                data-testid={`annotation-tool-${kind}`}
                aria-pressed={state.tool === kind}
                aria-label={LABELS[kind]}
                aria-keyshortcuts={`Shift+${SHORTCUT_LETTERS[kind]}`}
                onClick={() => controller.toggleTool(kind)}
              >
                {ICONS[kind]}
              </button>
            </Tooltip>
            {kind === "balloon" && offerRenumber ? (
              <button
                type="button"
                className="tb-annotations__renumber"
                data-testid="renumber-balloons"
                disabled={changes === 0}
                onClick={() => controller.renumber()}
              >
                {ICONS.renumber}
                <span>
                  Renumber balloons
                  <span className="tb-annotations__count" data-testid="renumber-count">
                    {changes === 0
                      ? "Numbers run 1, 2, 3"
                      : `${changes} ${changes === 1 ? "label changes" : "labels change"}`}
                  </span>
                </span>
              </button>
            ) : null}
          </span>
        ))}
      </div>
      {state.tool ? (
        <div
          className="tb-annotation-instruction"
          role="status"
          data-testid="annotation-instruction"
        >
          {INSTRUCTIONS[state.tool]}
        </div>
      ) : null}
    </>
  );
}
