import "@excalidraw/excalidraw/index.css";
import "./lockdown.css";
import "./canvas.css";
import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
  Excalidraw,
  exportToCanvas,
  exportToSvg,
  FONT_FAMILY,
  Footer,
  MainMenu,
  newElementWith,
  restoreElements,
} from "@excalidraw/excalidraw";
import type {
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
} from "@excalidraw/excalidraw/types";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { sha256Hex } from "@/core/hash";
import type { SceneElement } from "@/core/sheets";
import { FONT_FAMILY_CLEAN } from "@/core/style";
import type { SheetSvgRequest } from "@/pdf";
import type { BoardCanvasProps, InitialScene } from "./BoardCanvas";
import type { CanvasApi, CanvasTools, SheetPicture } from "./canvasApi";
import { createCanvasApi } from "./canvasApi";
import { storedFileToCanvasFile } from "./files";
import { LOCKDOWN_PROPS } from "./lockdown";
import type { PrintRuntime } from "./printTools";
import { exposeCanvasToTests, hideCanvasFromTests } from "./testHook";
import type { MeasuredText } from "./textMeasurer";
import { createTextMeasurer } from "./textMeasurer";
import type { BinaryFiles } from "./types";

/** Turns a stored draft into what Excalidraw's `initialData` expects. */
async function toInitialData(
  scene: InitialScene | Promise<InitialScene> | undefined,
): Promise<ExcalidrawInitialDataState | null> {
  const loaded = await scene;
  if (!loaded) return null;
  const now = Date.now();
  const files = await Promise.all(loaded.files.map((file) => storedFileToCanvasFile(file, now)));
  // Stored elements are Excalidraw elements; Excalidraw validates and repairs them on load.
  return {
    elements: loaded.elements,
    // Frames do not clip, from the first frame on (see `handleApi`).
    appState: { ...loaded.appState, frameRendering: UNCLIPPED_FRAMES },
    files: Object.fromEntries(files.map((file) => [file.id, file])),
    scrollToContent: loaded.centreOnContent === true,
  } as unknown as ExcalidrawInitialDataState;
}

const UNCLIPPED_FRAMES = { enabled: true, name: true, outline: true, clip: false } as const;

/** The name the browser knows the clean font by: Excalidraw's own name for its number. */
const CLEAN_FONT_NAME =
  Object.entries(FONT_FAMILY).find(([, id]) => id === FONT_FAMILY_CLEAN)?.[0] ?? "Nunito";

/**
 * Lays text out exactly as Excalidraw does for a text element it creates: its own conversion of
 * a bare text element measures the text and fills in the size and the font's line height.
 */
function layOutCleanText(text: string, fontSize: number): MeasuredText {
  const [element] = convertToExcalidrawElements(
    // The font's number is Excalidraw's own; its types brand it, hence the cast.
    [{ type: "text", x: 0, y: 0, text, fontSize, fontFamily: FONT_FAMILY_CLEAN as never }],
    { regenerateIds: false },
  );
  if (element?.type !== "text") throw new Error("Excalidraw did not lay the text out");
  return { width: element.width, height: element.height, lineHeight: element.lineHeight };
}

/** Paper is white, whatever colour the canvas has on screen (OUT-2). */
const PAPER_COLOUR = "#ffffff";

/**
 * Draws elements as they print on a sheet (ARCHITECTURE §8.1, the raster emitter), with
 * Excalidraw's own export, so the picture is what the canvas draws.
 *
 * Exporting a frame gives a picture of exactly the frame's rectangle, which is what cuts
 * crossing elements off at the sheet's edge (SHT-6). Excalidraw would leave out elements that
 * belong to another frame; what prints on a sheet is decided by place alone (ARCHITECTURE
 * §6.2), so the copies handed over here belong to no frame. They are copies: nothing on the
 * canvas is touched.
 */
function drawSheet(request: SheetPicture, files: BinaryFiles): Promise<HTMLCanvasElement> {
  type ExportOptions = Parameters<typeof exportToCanvas>[0];
  return exportToCanvas({
    elements: request.elements.map((element) => ({
      ...element,
      frameId: null,
    })) as unknown as ExportOptions["elements"],
    appState: {
      exportBackground: request.background !== false,
      viewBackgroundColor: PAPER_COLOUR,
      // Never the dark theme, whatever the screen shows (CAN-3).
      exportWithDarkMode: false,
    },
    files,
    exportingFrame: request.frame as unknown as NonNullable<ExportOptions["exportingFrame"]>,
    getDimensions: () => ({
      width: request.width,
      height: request.height,
      scale: request.width / request.frame.width,
    }),
  });
}

/**
 * Excalidraw's own SVG of elements inside a frame (ARCHITECTURE §8.1, the vector emitter): the
 * paths are the ones the canvas draws, hand-drawn wobble included. The same rules as for the
 * picture above: exactly the frame's rectangle, copies that belong to no frame, never dark.
 * Fonts are not written into it: the PDF engine reads the font files itself.
 */
function exportSheetSvg(request: SheetSvgRequest): Promise<SVGSVGElement> {
  type ExportOptions = Parameters<typeof exportToSvg>[0];
  return exportToSvg({
    elements: request.elements.map((element) => ({
      ...element,
      frameId: null,
    })) as unknown as ExportOptions["elements"],
    appState: {
      exportBackground: false,
      viewBackgroundColor: PAPER_COLOUR,
      exportWithDarkMode: false,
      exportScale: 1,
      exportEmbedScene: false,
    },
    files: null,
    exportPadding: 0,
    exportingFrame: request.frame as unknown as NonNullable<ExportOptions["exportingFrame"]>,
    skipInliningFonts: true,
  });
}

/** One line in a font family, laid out by Excalidraw: the PDF engine reads how it is set. */
function sampleText(fontFamily: number, fontSize: number): SceneElement {
  const [element] = convertToExcalidrawElements(
    // The font's number is Excalidraw's own; its types brand it, hence the cast.
    [{ type: "text", x: 0, y: 0, text: "Hxg", fontSize, fontFamily: fontFamily as never }],
    { regenerateIds: false },
  );
  if (element?.type !== "text") throw new Error("Excalidraw did not lay the text out");
  return element as unknown as SceneElement;
}

let measuringContext: CanvasRenderingContext2D | null | undefined;

/** The width of text in a CSS font, measured the way Excalidraw measures it: by a 2D canvas. */
function measureWidth(font: string, text: string): number {
  measuringContext ??= document.createElement("canvas").getContext("2d");
  if (!measuringContext) throw new Error("The browser gave no canvas to measure text with");
  measuringContext.font = font;
  return measuringContext.measureText(text).width;
}

const PRINT_RUNTIME: PrintRuntime = {
  exportSvg: exportSheetSvg,
  sampleText,
  fonts: document.fonts,
  measure: measureWidth,
  read: async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`The font file answered ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  },
  origin: window.location.origin,
};

/** The parts of the Excalidraw runtime the canvas API changes a scene with. */
const CANVAS_TOOLS: CanvasTools = {
  withChanges: (element, changes) => newElementWith(element, changes),
  // The same repair Excalidraw gives a file it loads: every missing field gets its default.
  complete: (elements) =>
    restoreElements(elements as unknown as Parameters<typeof restoreElements>[0], null),
  capture: {
    undoable: CaptureUpdateAction.IMMEDIATELY,
    never: CaptureUpdateAction.NEVER,
    later: CaptureUpdateAction.EVENTUALLY,
  },
  text: createTextMeasurer({
    fontName: CLEAN_FONT_NAME,
    layOut: layOutCleanText,
    fonts: document.fonts,
  }),
  drawSheet,
  print: PRINT_RUNTIME,
};

/**
 * An image's id is the SHA-256 of the file the user chose, so the same picture always gets the
 * same id and is stored once (IN-5, ARCHITECTURE §5.2).
 */
const generateIdForFile = (file: File) => sha256Hex(file);

/**
 * The configured Excalidraw editor. This module, and only this module, pulls in the Excalidraw
 * runtime; it is loaded lazily through `BoardCanvas`.
 */
export default function ExcalidrawCanvas({
  theme,
  initialScene,
  readOnly = false,
  name,
  menuItems,
  footer,
  canvasLayer,
  onReady,
}: BoardCanvasProps) {
  // Excalidraw reads `initialData` once, so the first value is the one that counts.
  const [initialData] = useState(() => toInitialData(initialScene));
  const gone = useRef(false);
  const announcedCanvas = useRef<CanvasApi | undefined>(undefined);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  // A layout effect is cleaned up before Excalidraw, further down the tree, unmounts and
  // destroys its scene. From then on the canvas API reports that it is gone.
  useLayoutEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      hideCanvasFromTests(announcedCanvas.current);
    };
  }, []);

  const handleApi = useCallback((api: ExcalidrawImperativeAPI) => {
    // Sheets show what crosses their edge instead of hiding it (SHT-6): the part outside is
    // dimmed by Triya Board's own overlay, so a frame must not cut its content off. Excalidraw
    // goes back to clipping whenever it loads a scene, so this is watched for as long as the
    // canvas lives. The check is one comparison; it costs nothing on the pointer-move path.
    api.onChange((_elements, appState) => {
      if (appState.frameRendering.clip && !gone.current) {
        api.updateFrameRendering({ clip: false });
      }
    });
    const canvas = createCanvasApi(api, () => gone.current, CANVAS_TOOLS);
    let announced = false;
    const announce = () => {
      if (announced || gone.current) return;
      announced = true;
      stop();
      announcedCanvas.current = canvas;
      exposeCanvasToTests(canvas);
      onReadyRef.current?.(canvas);
    };
    // The canvas is ready once the initial scene has been applied, which Excalidraw reports by
    // clearing `isLoading`. Until then this check runs on every change; afterwards it is gone.
    const stop = api.onChange((_elements, appState) => {
      if (!appState.isLoading) announce();
    });
    if (!api.getAppState().isLoading) announce();
  }, []);

  return (
    <div className="triya-canvas" data-testid="board-canvas">
      <Excalidraw
        {...LOCKDOWN_PROPS}
        theme={theme}
        initialData={initialData}
        viewModeEnabled={readOnly}
        name={name}
        generateIdForFile={generateIdForFile}
        excalidrawAPI={handleApi}
        handleKeyboardGlobally
      >
        <MainMenu>
          {menuItems?.map((item) => (
            <MainMenu.Item
              key={item.id}
              className="triya-menu-item"
              data-testid={`menu-${item.id}`}
              onSelect={item.onSelect}
            >
              {item.label}
            </MainMenu.Item>
          ))}
          {menuItems && menuItems.length > 0 ? <MainMenu.Separator /> : null}
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
        {footer ? <Footer>{footer}</Footer> : null}
        {canvasLayer}
      </Excalidraw>
    </div>
  );
}
