import type { ShapedPoint, SnapSource } from "@/core/drawingAids";
import { keyPoints, shapePoint } from "@/core/drawingAids";
import { ANNOTATION_MIN_DRAG_PX, ANNOTATION_TEXT_SIZE, SNAP_RADIUS_PX } from "@/core/limits";
import type { Point, Rect, SceneElement } from "@/core/sheets";
import type { CanvasApi, CanvasPointerDown, DrawingAids } from "@/excalidraw";
import type { AnnotationElement, AnnotationKind } from "@/smart/annotations";
import {
  balloonElements,
  dimensionElements,
  findBalloons,
  leaderElements,
  nextBalloonNumber,
  renumberBalloons,
  renumberCount,
  revisionCloudElement,
  sheetAround,
} from "@/smart/annotations";

/**
 * The annotation tools (ANN-1, ANN-2, ARCHITECTURE §6.5): the tool strip's state, the pointer
 * gestures that draw an annotation, the grid and snap toggles, and "Renumber balloons".
 *
 * A tool is one of Excalidraw's custom tools: while it is active Excalidraw draws nothing, and
 * this controller follows the pointer from the pointer-down Excalidraw reports to the pointer-up,
 * showing a preview of its own. On release the annotation's elements go onto the canvas in one
 * step of the undo history. After one use the tool goes back to selecting, unless the canvas's
 * tool lock is on.
 *
 * The points it places follow the drawing aids (D-110, D-111): with Snap on they catch on the key
 * points of the shapes nearby, else with the grid on they land on it; with Shift held a dimension
 * or a leader stays horizontal or vertical.
 */

export const ANNOTATION_KINDS = ["dimension", "leader", "revcloud", "balloon"] as const;

/** The custom tool name Excalidraw is given for each annotation tool. */
const TOOL_PREFIX = "triya-";

/** The keyboard shortcuts: Shift and a letter. Excalidraw uses none of these (checked on 0.18.1). */
export const ANNOTATION_SHORTCUTS: Readonly<Record<AnnotationKind, string>> = {
  dimension: "KeyD",
  leader: "KeyL",
  revcloud: "KeyC",
  balloon: "KeyB",
};

/** A drawing in progress, in scene units. */
export interface Gesture {
  readonly kind: AnnotationKind;
  readonly start: Point;
  readonly end: Point;
  /** The key point the end (or a balloon's centre) has caught on with Snap on, for a mark. */
  readonly caught?: Point;
}

/** The tools that draw a line, which Shift keeps horizontal or vertical (D-111). */
const LINE_KINDS: ReadonlySet<AnnotationKind> = new Set(["dimension", "leader"]);

export interface AnnotationsState {
  /** The annotation tool that is active, or null. */
  readonly tool: AnnotationKind | null;
  readonly aids: DrawingAids;
  /** Whether "Renumber balloons" would change anything. */
  readonly canRenumber: boolean;
  /** How many balloons "Renumber balloons" would give a new number (UI-7). */
  readonly renumberChanges: number;
  /** Whether a balloon is selected: "Renumber balloons" is then offered beside the rail. */
  readonly balloonSelected: boolean;
  /**
   * Whether the dock lies over the canvas (UI-11, D-060). The rail hides under it then; beside
   * the canvas, the dock leaves the rail its place 12 px to its left.
   */
  readonly dockOver: boolean;
}

/** Where the grid and snap toggles are remembered: on this device, for every board. */
export interface AidsStore {
  load(): Promise<Partial<DrawingAids>>;
  save(aids: DrawingAids): void;
}

export interface AnnotationsControllerOptions {
  readonly canvas: CanvasApi;
  /** Whether this window may change the board. */
  readonly canWrite: () => boolean;
  readonly aids?: AidsStore;
  /** Unique element ids. Random unless a test says otherwise. */
  readonly newId?: () => string;
}

export interface AnnotationsController {
  getState(): AnnotationsState;
  subscribe(listener: () => void): () => void;
  /** The drawing in progress, for the preview. Changes on every pointer move. */
  getGesture(): Gesture | undefined;
  /** Calls `listener` when the drawing in progress changes. Returns a function that stops it. */
  onGesture(listener: () => void): () => void;
  /** Turns a tool on, or off when it is the active one. */
  toggleTool(kind: AnnotationKind): void;
  setAids(aids: Partial<DrawingAids>): void;
  /** "Renumber balloons": closes the gaps in the balloons' numbers, as one undo step. */
  renumber(): void;
  dispose(): void;
}

function randomId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(36).padStart(2, "0")).join("");
}

function kindOfTool(type: string): AnnotationKind | null {
  const prefix = `custom:${TOOL_PREFIX}`;
  if (!type.startsWith(prefix)) return null;
  const kind = type.slice(prefix.length);
  return (ANNOTATION_KINDS as readonly string[]).includes(kind) ? (kind as AnnotationKind) : null;
}

/** A point snapped to the grid, when the grid is on. */
function onGrid(point: Point, step: number | null): Point {
  if (!step) return point;
  return [Math.round(point[0] / step) * step, Math.round(point[1] / step) * step];
}

function rectBetween(a: Point, b: Point): Rect {
  return {
    x: Math.min(a[0], b[0]),
    y: Math.min(a[1], b[1]),
    width: Math.abs(a[0] - b[0]),
    height: Math.abs(a[1] - b[1]),
  };
}

function boundsOf(elements: readonly SceneElement[]): Rect {
  const xs = elements.flatMap((element) => [element.x, element.x + element.width]);
  const ys = elements.flatMap((element) => [element.y, element.y + element.height]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Whether a key press belongs to a field the user is typing in. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

export function createAnnotationsController(
  options: AnnotationsControllerOptions,
): AnnotationsController {
  const { canvas, canWrite } = options;
  const newId = options.newId ?? randomId;
  const listeners = new Set<() => void>();
  const gestureListeners = new Set<() => void>();
  let disposed = false;

  const readAids = (): DrawingAids => {
    const appState = canvas.getAppState();
    return { grid: appState.gridModeEnabled, snap: appState.objectsSnapModeEnabled };
  };

  let state: AnnotationsState = {
    tool: kindOfTool(canvas.getActiveTool().type),
    aids: readAids(),
    canRenumber: false,
    renumberChanges: 0,
    balloonSelected: false,
    dockOver: canvas.dockMode() === "overlay",
  };
  const update = (changes: Partial<AnnotationsState>) => {
    state = { ...state, ...changes };
    for (const listener of [...listeners]) listener();
  };

  /** Set once the remembered toggles have been put on the canvas: changes from then on are kept. */
  let aidsKnown = options.aids === undefined;

  let gesture:
    | (Gesture & {
        readonly pointerId: number;
        /** The key points the gesture can catch on, with Snap on; worked out at its start. */
        readonly snapPoints: readonly Point[] | undefined;
      })
    | undefined;
  const gestureChanged = () => {
    for (const listener of [...gestureListeners]) listener();
  };

  /** Starts fetching the font's digits, so that a balloon or a label can be laid out at once. */
  const warmUp = () => void canvas.measureText("0123456789", ANNOTATION_TEXT_SIZE);

  // ── What the strip shows ──────────────────────────────────────────────────────────────────

  let balloonCheck: ReturnType<typeof setTimeout> | undefined;
  const checkBalloons = () => {
    balloonCheck = undefined;
    if (disposed) return;
    const elements = canvas.getElements();
    const renumberChanges = renumberCount(elements);
    const selected = canvas.getAppState().selectedElementIds;
    const balloonSelected = findBalloons(elements).some(
      (balloon) =>
        selected[balloon.circle.id] === true ||
        (balloon.label !== undefined && selected[balloon.label.id] === true),
    );
    if (renumberChanges !== state.renumberChanges || balloonSelected !== state.balloonSelected) {
      update({ renumberChanges, canRenumber: renumberChanges > 0, balloonSelected });
    }
  };

  // Runs on every change the canvas reports, also while the pointer moves: a few reads, and the
  // balloon count once things have been quiet for a moment.
  const stopWatching = canvas.onChange(() => {
    if (disposed) return;
    const tool = kindOfTool(canvas.getActiveTool().type);
    const dockOver = canvas.dockMode() === "overlay";
    const aids = readAids();
    const aidsChanged = aids.grid !== state.aids.grid || aids.snap !== state.aids.snap;
    if (tool !== null && tool !== state.tool) warmUp();
    if (tool !== state.tool || dockOver !== state.dockOver || aidsChanged) {
      update({ tool, dockOver, aids });
    }
    // Excalidraw's own controls (its context menu, its shortcuts) change them too.
    if (aidsChanged && aidsKnown) options.aids?.save(aids);
    if (tool === null && gesture) cancelGesture();
    if (balloonCheck === undefined) balloonCheck = setTimeout(checkBalloons, 150);
  });
  checkBalloons();
  warmUp();

  if (options.aids) {
    options.aids.load().then(
      (remembered) => {
        if (disposed) return;
        const current = readAids();
        const wanted = { ...current, ...remembered };
        if (wanted.grid !== current.grid || wanted.snap !== current.snap) {
          canvas.setDrawingAids(wanted);
        }
        aidsKnown = true;
        update({ aids: readAids() });
      },
      (error: unknown) => {
        console.error("The grid and snap settings could not be read", error);
        aidsKnown = true;
      },
    );
  }

  // ── Drawing ──────────────────────────────────────────────────────────────────────────────

  const toScene = (clientX: number, clientY: number): Point => {
    const view = canvas.getAppState();
    const zoom = view.zoom.value;
    return [
      (clientX - view.offsetLeft) / zoom - view.scrollX,
      (clientY - view.offsetTop) / zoom - view.scrollY,
    ];
  };
  const gridStep = (): number | null => {
    const view = canvas.getAppState();
    return view.gridModeEnabled ? view.gridSize : null;
  };

  /**
   * Where a point of the annotation goes for the pointer at `raw` (ANN-2, D-110, D-111): on a
   * key point nearby with Snap on, else on the grid with the grid on; with Shift, a dimension
   * or a leader stays horizontal or vertical from `origin`.
   */
  const aim = (
    raw: Point,
    origin: Point | undefined,
    lockAxis: boolean,
    snapPoints: readonly Point[] | undefined,
  ): ShapedPoint => {
    const zoom = canvas.getAppState().zoom.value;
    const shaped = shapePoint(raw, {
      origin,
      lockAxis,
      snap: snapPoints ? { points: snapPoints, radius: SNAP_RADIUS_PX / zoom } : undefined,
    });
    return shaped.caught ? shaped : { point: onGrid(shaped.point, gridStep()) };
  };

  /** The key points of everything on the canvas, when Snap is on. */
  const snapPointsNow = (): Point[] | undefined =>
    readAids().snap
      ? keyPoints(canvas.getElements() as unknown as readonly SnapSource[])
      : undefined;

  /** Where the gesture's end goes for this pointer event. */
  const endFor = (event: PointerEvent): ShapedPoint => {
    if (!gesture) return { point: toScene(event.clientX, event.clientY) };
    if (gesture.kind === "balloon") return { point: gesture.start, caught: gesture.caught };
    return aim(
      toScene(event.clientX, event.clientY),
      gesture.start,
      event.shiftKey && LINE_KINDS.has(gesture.kind),
      gesture.snapPoints,
    );
  };

  const stopFollowing = () => {
    window.removeEventListener("pointermove", follow, true);
    window.removeEventListener("pointerup", release, true);
    window.removeEventListener("pointercancel", cancel, true);
    window.removeEventListener("pointerdown", secondPointer, true);
  };

  const cancelGesture = () => {
    if (!gesture) return;
    gesture = undefined;
    stopFollowing();
    gestureChanged();
  };

  function follow(event: PointerEvent) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const end = endFor(event);
    gesture = { ...gesture, end: end.point, caught: end.caught };
    gestureChanged();
  }

  function cancel(event: PointerEvent) {
    if (gesture && event.pointerId === gesture.pointerId) cancelGesture();
  }

  /** A second finger: a pinch or a pan, which is the canvas's. The drawing is given up. */
  function secondPointer(event: PointerEvent) {
    if (gesture && event.pointerId !== gesture.pointerId) cancelGesture();
  }

  function release(event: PointerEvent) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const done = { ...gesture, end: endFor(event).point };
    const zoom = canvas.getAppState().zoom.value;
    const dragged =
      Math.hypot(done.end[0] - done.start[0], done.end[1] - done.start[1]) * zoom >=
      ANNOTATION_MIN_DRAG_PX;
    gesture = undefined;
    stopFollowing();
    gestureChanged();
    // A tap makes a balloon; the others are drawn by dragging, and a tap leaves the tool on.
    if (done.kind !== "balloon" && !dragged) return;
    // Excalidraw is still finishing the pointer-up: the elements go on in a task of their own.
    setTimeout(() => {
      if (!disposed) create(done.kind, done.start, done.end);
    }, 0);
  }

  const stopPointer = canvas.onPointerDown((pointer: CanvasPointerDown) => {
    const kind = kindOfTool(pointer.tool);
    if (!kind || disposed || !canWrite()) return;
    cancelGesture();
    const snapPoints = snapPointsNow();
    const start = aim(toScene(pointer.clientX, pointer.clientY), undefined, false, snapPoints);
    gesture = {
      kind,
      start: start.point,
      end: start.point,
      caught: start.caught,
      pointerId: pointer.pointerId,
      snapPoints,
    };
    window.addEventListener("pointermove", follow, true);
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("pointerdown", secondPointer, true);
    gestureChanged();
  });

  let waitingForText: (() => void) | undefined;
  const create = (kind: AnnotationKind, start: Point, end: Point, attempt = 0) => {
    if (!canWrite()) return;
    const elements = canvas.getElements();
    const appState = canvas.getAppState();
    const style = { strokeColor: appState.currentItemStrokeColor };
    const base = { style, measure: canvas.measureText, newId };
    const draft = (frameId: string | null) => {
      const shared = { ...base, frameId };
      switch (kind) {
        case "dimension":
          return dimensionElements(start, end, shared);
        case "leader":
          return leaderElements(start, end, shared);
        case "revcloud":
          return [revisionCloudElement(rectBetween(start, end), shared)];
        case "balloon":
          return balloonElements(start, nextBalloonNumber(elements), shared);
      }
    };
    const first = draft(null);
    if (!first) {
      // The clean font has not arrived yet, which is only so for a moment after the app starts.
      if (attempt >= 3) return;
      waitingForText?.();
      const stop = canvas.onTextMeasurable(() => {
        stop();
        waitingForText = undefined;
        if (!disposed) create(kind, start, end, attempt + 1);
      });
      waitingForText = stop;
      return;
    }
    // On the sheet that holds it, like anything else drawn there.
    const frameId = sheetAround(elements, boundsOf(first));
    const made: AnnotationElement[] | undefined = frameId === null ? first : draft(frameId);
    if (!made) return;
    const [main] = made;
    if (!main) return;
    if (!canvas.getActiveTool().locked) canvas.setActiveTool("selection");
    const typed = kind === "dimension" || kind === "leader";
    // The label is typed next, and joins this step: one undo takes back the whole annotation.
    canvas.applyElements([...elements, ...made], { undoable: typed ? "with-next" : true });
    if (kind === "dimension") canvas.editText(main.id);
    else if (kind === "leader") canvas.editText(made[1]?.id ?? main.id);
    else canvas.selectElements([main.id]);
  };

  // ── Keyboard ─────────────────────────────────────────────────────────────────────────────

  const onKey = (event: KeyboardEvent) => {
    if (!event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    if (isTyping(event.target) || !canWrite()) return;
    if (canvas.getAppState().editingTextElement !== null) return;
    const kind = ANNOTATION_KINDS.find(
      (candidate) => ANNOTATION_SHORTCUTS[candidate] === event.code,
    );
    if (!kind) return;
    event.preventDefault();
    event.stopPropagation();
    controller.toggleTool(kind);
  };
  window.addEventListener("keydown", onKey, true);

  const controller: AnnotationsController = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getGesture: () => gesture,
    onGesture(listener) {
      gestureListeners.add(listener);
      return () => gestureListeners.delete(listener);
    },
    toggleTool(kind) {
      if (disposed || !canWrite()) return;
      if (kindOfTool(canvas.getActiveTool().type) === kind) {
        canvas.setActiveTool("selection");
      } else {
        canvas.setActiveTool({ custom: `${TOOL_PREFIX}${kind}` });
      }
      update({ tool: kindOfTool(canvas.getActiveTool().type) });
    },
    setAids(aids) {
      if (disposed) return;
      canvas.setDrawingAids(aids);
      const next = readAids();
      options.aids?.save(next);
      update({ aids: next });
    },
    renumber() {
      if (disposed || !canWrite()) return;
      const elements = canvas.getElements();
      const next = renumberBalloons(elements, canvas.measureText);
      if (next === elements) return;
      canvas.applyElements(next, { undoable: true });
      checkBalloons();
    },
    dispose() {
      disposed = true;
      cancelGesture();
      stopPointer();
      stopWatching();
      window.removeEventListener("keydown", onKey, true);
      waitingForText?.();
      if (balloonCheck !== undefined) clearTimeout(balloonCheck);
      listeners.clear();
      gestureListeners.clear();
    },
  };
  return controller;
}
