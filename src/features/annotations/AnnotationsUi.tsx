import "./annotations.css";
import type { ReactNode } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Point } from "@/core/sheets";
import type { CanvasApi } from "@/excalidraw";
import type { AnnotationKind } from "@/smart/annotations";
import { revisionCloudShape } from "@/smart/annotations";
import type { AidsStore, AnnotationsController, Gesture } from "./controller";
import { ANNOTATION_KINDS, createAnnotationsController } from "./controller";

/** Where the grid and snap toggles are kept: the device's settings. */
export interface AnnotationSettings {
  get(key: "gridMode" | "snapMode"): Promise<boolean | undefined>;
  set(key: "gridMode" | "snapMode", value: boolean): Promise<void>;
}

export interface AnnotationsUiProps {
  readonly canvas: CanvasApi;
  readonly readOnly: boolean;
  /** Undefined until storage is open: the toggles are then not remembered. */
  readonly settings: AnnotationSettings | undefined;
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

const svg = (children: ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    width="22"
    height="22"
    aria-hidden="true"
    focusable="false"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

const ICONS: Readonly<Record<AnnotationKind | "grid" | "snap" | "renumber", ReactNode>> = {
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
  grid: svg(<path d="M4 4h16v16H4zM4 9.33h16M4 14.67h16M9.33 4v16M14.67 4v16" strokeWidth="1.2" />),
  snap: svg(
    <>
      <path d="M7 4v6a5 5 0 0 0 10 0V4" />
      <path d="M7 4h3v6M17 4h-3v6" />
      <path d="M4 20h4M16 20h4" strokeDasharray="1 2" />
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

/** The preview of the annotation being drawn: Excalidraw draws nothing for a custom tool. */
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
      if (!gesture && !painted) return;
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
      painted = gesture !== undefined;
      target.dataset.drawing = gesture?.kind ?? "";
      if (!gesture) return;
      const view = canvas.getAppState();
      setDark(view.theme === "dark");
      const zoom = view.zoom.value;
      const scale = ratio * zoom;
      context.setTransform(scale, 0, 0, scale, view.scrollX * scale, view.scrollY * scale);
      context.strokeStyle = view.currentItemStrokeColor;
      context.lineCap = "round";
      drawGesture(context, gesture, zoom);
    };
    const request = () => {
      if (frame === 0) frame = requestAnimationFrame(draw);
    };
    const stop = controller.onGesture(request);
    return () => {
      stop();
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
 * The annotation tools (ANN-1, ANN-2): the strip of four tools, the grid and snap toggles and
 * "Renumber balloons", and the preview of what is being drawn. Hidden in a read-only window.
 */
export function AnnotationsUi({ canvas, readOnly, settings }: AnnotationsUiProps) {
  const readOnlyNow = useRef(readOnly);
  readOnlyNow.current = readOnly;
  const [controller, setController] = useState<AnnotationsController>();

  useEffect(() => {
    const aids: AidsStore | undefined = settings && {
      load: async () => {
        const [grid, snap] = await Promise.all([
          settings.get("gridMode"),
          settings.get("snapMode"),
        ]);
        return {
          ...(grid === undefined ? {} : { grid }),
          ...(snap === undefined ? {} : { snap }),
        };
      },
      save: (next) => {
        void Promise.all([
          settings.set("gridMode", next.grid),
          settings.set("snapMode", next.snap),
        ]);
      },
    };
    const created = createAnnotationsController({
      canvas,
      canWrite: () => !readOnlyNow.current,
      aids,
    });
    setController(created);
    return () => {
      created.dispose();
      setController(undefined);
    };
  }, [canvas, settings]);

  if (!controller) return null;
  return (
    <>
      <AnnotationPreview controller={controller} canvas={canvas} />
      {readOnly ? null : <ToolStrip controller={controller} />}
    </>
  );
}

function ToolStrip({ controller }: { readonly controller: AnnotationsController }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  if (state.sidebarOpen) return null;
  return (
    <div
      className="tb-annotations"
      role="toolbar"
      aria-label="Annotations"
      aria-orientation="vertical"
      data-testid="annotation-tools"
    >
      {ANNOTATION_KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          data-testid={`annotation-tool-${kind}`}
          aria-pressed={state.tool === kind}
          aria-label={LABELS[kind]}
          title={`${LABELS[kind]} — Shift+${SHORTCUT_LETTERS[kind]}`}
          onClick={() => controller.toggleTool(kind)}
        >
          {ICONS[kind]}
        </button>
      ))}
      <div className="tb-annotations__rule" />
      <button
        type="button"
        data-testid="toggle-grid"
        aria-pressed={state.aids.grid}
        aria-label="Grid"
        title="Grid"
        onClick={() => controller.setAids({ grid: !state.aids.grid })}
      >
        {ICONS.grid}
      </button>
      <button
        type="button"
        data-testid="toggle-snap"
        aria-pressed={state.aids.snap}
        aria-label="Snap to objects"
        title="Snap to objects"
        onClick={() => controller.setAids({ snap: !state.aids.snap })}
      >
        {ICONS.snap}
      </button>
      <div className="tb-annotations__rule" />
      <button
        type="button"
        data-testid="renumber-balloons"
        aria-label="Renumber balloons"
        title="Renumber balloons: close the gaps"
        disabled={!state.canRenumber}
        onClick={() => controller.renumber()}
      >
        {ICONS.renumber}
      </button>
    </div>
  );
}
