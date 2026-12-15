import type { ShapedPoint, SnapSource } from "@/core/drawingAids";
import { keyPoints, nearestKeyPoint, shapePoint } from "@/core/drawingAids";
import { SNAP_RADIUS_PX } from "@/core/limits";
import type { Point } from "@/core/sheets";

/**
 * Shift and Snap for Excalidraw's own line and arrow tools (ANN-2, DECISIONS D-110, D-111).
 *
 * Excalidraw locks a line to 15° steps with Shift and snaps nothing but boxes to other shapes.
 * Triya Board wants a line held truly horizontal or vertical, and its ends caught on the corners,
 * middles and centres of the shapes around it. Excalidraw cannot be told so, and is not changed:
 * instead, while a line or an arrow is being drawn, the pointer it is given is the one the
 * drawing aids want. A pointer event that would land elsewhere is stopped in the window's
 * capture phase, before anything in the page sees it, and the same event, moved, is sent in its
 * place. Excalidraw then draws, binds and finishes the line as it would for a hand that had moved
 * there itself.
 *
 * The check on each pointer move is one read of the app state unless Shift is held or Snap is
 * on, and even then nothing unless a line is being drawn: the pointer-move path stays clear.
 */

/** The part of Excalidraw's state this reads. */
export interface DrawingState {
  readonly objectsSnapModeEnabled: boolean;
  readonly zoom: { readonly value: number };
  readonly scrollX: number;
  readonly scrollY: number;
  readonly offsetLeft: number;
  readonly offsetTop: number;
  readonly width: number;
  readonly height: number;
  readonly activeTool: { readonly type: string };
  readonly newElement: LineInProgress | null;
  readonly multiElement: LineInProgress | null;
}

/** A line or an arrow being drawn, as Excalidraw keeps it. */
export interface LineInProgress {
  readonly id: string;
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly points: readonly (readonly number[])[];
  /** An elbow arrow routes itself at right angles: it is left to Excalidraw. */
  readonly elbowed?: boolean;
}

export interface DrawingSource {
  getAppState(): DrawingState;
  getSceneElements(): readonly SnapSource[];
}

export interface DrawingInput {
  /** The key point the end of the line being drawn has caught on, for a mark on the screen. */
  caught(): Point | undefined;
  /** Calls `listener` when `caught` changes. Returns a function that stops it. */
  onCaught(listener: () => void): () => void;
  /** Stops watching the pointer. */
  stop(): void;
}

const LINE_TOOLS: ReadonlySet<string> = new Set(["line", "arrow"]);

/** The line being drawn and where its last segment starts, in scene units. */
export function segmentInProgress(
  state: DrawingState,
): { readonly line: LineInProgress; readonly origin: Point } | undefined {
  const line = state.multiElement ?? state.newElement;
  if (!line || !LINE_TOOLS.has(line.type) || line.elbowed) return undefined;
  const { points } = line;
  // The last point follows the pointer; the segment starts at the one before it. A line that
  // has just been started has only its first point.
  const from = points.length > 1 ? points[points.length - 2] : points[0];
  if (!from) return undefined;
  return { line, origin: [line.x + (from[0] ?? 0), line.y + (from[1] ?? 0)] };
}

export function toScene(state: DrawingState, clientX: number, clientY: number): Point {
  const zoom = state.zoom.value;
  return [
    (clientX - state.offsetLeft) / zoom - state.scrollX,
    (clientY - state.offsetTop) / zoom - state.scrollY,
  ];
}

export function toClient(state: DrawingState, point: Point): Point {
  const zoom = state.zoom.value;
  return [
    (point[0] + state.scrollX) * zoom + state.offsetLeft,
    (point[1] + state.scrollY) * zoom + state.offsetTop,
  ];
}

/** The part of the scene that is on the screen, in scene units. */
function visibleArea(state: DrawingState) {
  const zoom = state.zoom.value;
  return {
    x: -state.scrollX,
    y: -state.scrollY,
    width: state.width / zoom,
    height: state.height / zoom,
  };
}

/** The same pointer event, at another place in the window. */
function movedEvent(event: PointerEvent, clientX: number, clientY: number): PointerEvent {
  const dx = clientX - event.clientX;
  const dy = clientY - event.clientY;
  return new PointerEvent(event.type, {
    bubbles: event.bubbles,
    cancelable: event.cancelable,
    composed: event.composed,
    view: event.view,
    detail: event.detail,
    screenX: event.screenX + dx,
    screenY: event.screenY + dy,
    clientX,
    clientY,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    metaKey: event.metaKey,
    button: event.button,
    buttons: event.buttons,
    relatedTarget: event.relatedTarget,
    pointerId: event.pointerId,
    width: event.width,
    height: event.height,
    pressure: event.pressure,
    tangentialPressure: event.tangentialPressure,
    tiltX: event.tiltX,
    tiltY: event.tiltY,
    twist: event.twist,
    pointerType: event.pointerType,
    isPrimary: event.isPrimary,
  });
}

/**
 * Starts shaping the pointer for Excalidraw's line and arrow tools. `isGone` reports that the
 * canvas has left the screen: the watch then ends by itself.
 */
export function watchDrawingInput(
  source: DrawingSource,
  isGone: () => boolean = () => false,
  target: Window = window,
): DrawingInput {
  const listeners = new Set<() => void>();
  /** The events this sent itself, which pass untouched. */
  const ours = new WeakSet<Event>();
  let caught: Point | undefined;
  /** The key points around the line being drawn, worked out once per line. */
  let cache: { readonly lineId: string; readonly points: Point[] } | undefined;

  const setCaught = (next: Point | undefined) => {
    if (next?.[0] === caught?.[0] && next?.[1] === caught?.[1]) return;
    caught = next;
    for (const listener of [...listeners]) listener();
  };

  const pointsAround = (state: DrawingState, leaveOut: string): Point[] => {
    if (cache?.lineId === leaveOut) return cache.points;
    const points = keyPoints(source.getSceneElements(), new Set([leaveOut]), visibleArea(state));
    cache = { lineId: leaveOut, points };
    return points;
  };

  /** Sends `event` on at `point` instead, when that is somewhere else. */
  const redirect = (event: PointerEvent, state: DrawingState, shaped: ShapedPoint) => {
    const [clientX, clientY] = toClient(state, shaped.point);
    if (Math.abs(clientX - event.clientX) < 0.01 && Math.abs(clientY - event.clientY) < 0.01) {
      return;
    }
    event.stopImmediatePropagation();
    const moved = movedEvent(event, clientX, clientY);
    ours.add(moved);
    (event.target ?? target).dispatchEvent(moved);
  };

  const gone = () => {
    if (!isGone()) return false;
    stop();
    return true;
  };

  /** The end of the segment being drawn follows the drawing aids. */
  const onMove = (event: PointerEvent) => {
    if (ours.has(event) || !event.isPrimary || gone()) return;
    const state = source.getAppState();
    if (!event.shiftKey && !state.objectsSnapModeEnabled) {
      setCaught(undefined);
      return;
    }
    const segment = segmentInProgress(state);
    if (!segment) {
      cache = undefined;
      setCaught(undefined);
      return;
    }
    const radius = SNAP_RADIUS_PX / state.zoom.value;
    const shaped = shapePoint(toScene(state, event.clientX, event.clientY), {
      origin: segment.origin,
      lockAxis: event.shiftKey,
      snap: state.objectsSnapModeEnabled
        ? { points: pointsAround(state, segment.line.id), radius }
        : undefined,
    });
    setCaught(shaped.caught);
    redirect(event, state, shaped);
    if (event.type === "pointerup") {
      cache = undefined;
      setCaught(undefined);
    }
  };

  /** With Snap on, a line or an arrow starts on a key point near the pointer. */
  const onDown = (event: PointerEvent) => {
    if (ours.has(event) || !event.isPrimary || event.button !== 0 || gone()) return;
    // A finger's pointer-down is left alone: Excalidraw captures the pointer, which a sent
    // event cannot always do for a touch. Its end still snaps.
    if (event.pointerType === "touch") return;
    const state = source.getAppState();
    if (!state.objectsSnapModeEnabled || !LINE_TOOLS.has(state.activeTool.type)) return;
    if (state.multiElement || state.newElement) return;
    if (!(event.target instanceof HTMLCanvasElement)) return;
    const points = keyPoints(source.getSceneElements(), new Set(), visibleArea(state));
    const start = nearestKeyPoint(
      points,
      toScene(state, event.clientX, event.clientY),
      SNAP_RADIUS_PX / state.zoom.value,
    );
    if (!start) return;
    redirect(event, state, { point: start, caught: start });
  };

  const options = { capture: true } as const;
  target.addEventListener("pointerdown", onDown, options);
  target.addEventListener("pointermove", onMove, options);
  target.addEventListener("pointerup", onMove, options);

  function stop() {
    target.removeEventListener("pointerdown", onDown, options);
    target.removeEventListener("pointermove", onMove, options);
    target.removeEventListener("pointerup", onMove, options);
    listeners.clear();
    caught = undefined;
  }

  return {
    caught: () => caught,
    onCaught(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop,
  };
}
