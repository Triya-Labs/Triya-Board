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
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { sha256Hex } from "@/core/hash";
import { DOCK_MIN_CANVAS_WIDTH_PX } from "@/core/limits";
import type { StoredElement } from "@/core/model";
import type { SceneElement } from "@/core/sheets";
import { FONT_FAMILY_CLEAN } from "@/core/style";
import type { SheetSvgRequest } from "@/pdf";
import { Icon } from "@/ui/icons";
import type {
  BoardCanvasProps,
  CanvasMenuGroup,
  CanvasMenuItem,
  InitialScene,
} from "./BoardCanvas";
import type { CanvasApi, CanvasTools, SheetPicture, TextRestyler } from "./canvasApi";
import { createCanvasApi } from "./canvasApi";
import type { DockWatch } from "./Dock";
import { Dock, watchDock } from "./Dock";
import { DOCK_SIDEBAR, sidebarTab } from "./dock";
import { storedFileToCanvasFile } from "./files";
import { createLibraryHub } from "./library";
import { LOCKDOWN_PROPS } from "./lockdown";
import { MoreTools } from "./MoreTools";
import { moreToolsItems } from "./moreToolsMenu";
import type { PrintRuntime } from "./printTools";
import { exposeCanvasToTests, hideCanvasFromTests } from "./testHook";
import type { MeasuredText } from "./textMeasurer";
import { createTextMeasurer } from "./textMeasurer";
import { renderStoredThumbnail, renderThumbnail } from "./thumbnail";
import { focusMenuButton, nameMenuButton } from "./topRow";
import type { BinaryFiles, ExcalidrawElement } from "./types";

/** Board thumbnails (Phase 18), reached through `loadThumbnailPainter` in the loader. */
export const thumbnails = { renderThumbnail, renderStoredThumbnail };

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

/** The name the browser knows one of Excalidraw's fonts by. */
function fontName(fontFamily: number): string | undefined {
  return Object.entries(FONT_FAMILY).find(([, id]) => id === fontFamily)?.[0];
}

type Skeleton = Parameters<typeof convertToExcalidrawElements>[0];

/**
 * Text in another font (D-112), laid out by Excalidraw itself, as its own font picker would: its
 * conversion gives the font's line height, and for text inside a box the wrapping, the place in
 * the box and the box's new height when the text no longer fits. Free text and an arrow's label
 * are measured again by Excalidraw's repair, which keeps their alignment.
 */
const TEXT_RESTYLER: TextRestyler = {
  async load(fontFamily, fontSize, text) {
    const name = fontName(fontFamily);
    if (name) await document.fonts.load(`${fontSize}px "${name}"`, text || "0");
  },
  refit(text, container, fontFamily) {
    if (text.type !== "text") return undefined;
    const source = text.originalText || text.text;
    // The font numbers are Excalidraw's own; its types brand them, hence the casts.
    const family = fontFamily as never;
    const [probe] = convertToExcalidrawElements(
      [{ type: "text", x: 0, y: 0, text: source, fontSize: text.fontSize, fontFamily: family }],
      { regenerateIds: false },
    );
    if (probe?.type !== "text") return undefined;
    const lineHeight = probe.lineHeight;
    if (
      container &&
      (container.type === "rectangle" ||
        container.type === "ellipse" ||
        container.type === "diamond")
    ) {
      const laidOut = convertToExcalidrawElements(
        [
          {
            type: container.type,
            x: container.x,
            y: container.y,
            width: container.width,
            height: container.height,
            label: {
              text: source,
              fontSize: text.fontSize,
              fontFamily: family,
              textAlign: text.textAlign,
              verticalAlign: text.verticalAlign,
            },
          },
        ] as Skeleton,
        { regenerateIds: true },
      );
      const box = laidOut.find((element) => element.type === container.type);
      const label = laidOut.find((element) => element.type === "text");
      if (!box || label?.type !== "text") return undefined;
      return {
        text: {
          fontFamily,
          lineHeight,
          text: label.text,
          x: label.x,
          y: label.y,
          width: label.width,
          height: label.height,
        },
        ...(box.height === container.height ? {} : { container: { height: box.height } }),
      };
    }
    const [measured] = restoreElements(
      [
        { ...text, fontFamily: family, lineHeight, text: source },
        ...(container ? [container] : []),
      ] as ExcalidrawElement[],
      null,
      // Excalidraw measures text again only on its repair pass, which needs both options.
      { refreshDimensions: true, repairBindings: true },
    );
    if (measured?.type !== "text") return undefined;
    return {
      text: {
        fontFamily,
        lineHeight,
        text: measured.text,
        x: measured.x,
        y: measured.y,
        width: measured.width,
        height: measured.height,
      },
    };
  },
};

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

/**
 * A library item's picture for the library panel: Excalidraw's own SVG of its shapes, as its
 * own library shows them. The fonts are the page's, so none are written into it.
 */
async function previewSvg(
  elements: readonly StoredElement[],
  files: BinaryFiles,
  dark: boolean,
): Promise<string> {
  type ExportOptions = Parameters<typeof exportToSvg>[0];
  const svg = await exportToSvg({
    elements: restoreElements(
      elements as unknown as Parameters<typeof restoreElements>[0],
      null,
    ) as unknown as ExportOptions["elements"],
    appState: {
      exportBackground: false,
      exportWithDarkMode: dark,
      viewBackgroundColor: PAPER_COLOUR,
      exportEmbedScene: false,
    },
    files,
    exportPadding: 8,
    skipInliningFonts: true,
  });
  return svg.outerHTML;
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
  previewSvg,
  restyleText: TEXT_RESTYLER,
};

/**
 * The canvas's options: the privacy lockdown, and the width from which the dock may sit beside
 * the canvas (UI-11), which Excalidraw and the app's own layout must agree on.
 */
const UI_OPTIONS = {
  ...LOCKDOWN_PROPS.UIOptions,
  dockedSidebarBreakpoint: DOCK_MIN_CANVAS_WIDTH_PX,
};

/**
 * An image's id is the SHA-256 of the file the user chose, so the same picture always gets the
 * same id and is stored once (IN-5, ARCHITECTURE §5.2).
 */
const generateIdForFile = (file: File) => sha256Hex(file);

/** The groups of the canvas menu, in order. */
const CANVAS_MENU_GROUPS: readonly CanvasMenuGroup[] = [
  "board",
  "insert",
  "output",
  "view",
  "help",
];

const GROUP_TITLES: Readonly<Record<CanvasMenuGroup, string>> = {
  board: "Board",
  insert: "Insert",
  output: "Output",
  view: "View",
  help: "Help",
};

/** Excalidraw's own menu items that stay (PRV-1, UI-8), in the group each belongs to. */
function builtInItems(group: CanvasMenuGroup) {
  switch (group) {
    case "output":
      return <MainMenu.DefaultItems.SaveAsImage />;
    case "view":
      return (
        <>
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </>
      );
    default:
      // Excalidraw's own "Help" is not offered: Triya Board's help comes first and opens
      // Excalidraw's, its keyboard shortcuts, as "Keyboard shortcuts" (HELP-2). "Reset the
      // canvas" is not offered: it wipes a draft outside the Trash (REDESIGN Q7).
      return null;
  }
}

/** One group of the canvas menu: a heading, Triya Board's items, then Excalidraw's own. */
function CanvasMenuGroupItems({
  group,
  items,
}: {
  readonly group: CanvasMenuGroup;
  readonly items: readonly CanvasMenuItem[];
}) {
  const own = items.filter((item) => item.group === group);
  const builtIn = builtInItems(group);
  if (own.length === 0 && builtIn === null) return null;
  return (
    <MainMenu.Group title={GROUP_TITLES[group]} className="triya-menu-group">
      {own.map((item) => (
        <MainMenu.Item
          key={item.id}
          className="triya-menu-item"
          data-testid={`menu-${item.id}`}
          icon={<Icon name={item.icon} />}
          shortcut={item.shortcut}
          onSelect={() => {
            focusMenuButton();
            item.onSelect();
          }}
        >
          {item.label}
        </MainMenu.Item>
      ))}
      {builtIn}
    </MainMenu.Group>
  );
}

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
  topRight,
  footer,
  canvasLayer,
  dock,
  onReady,
}: BoardCanvasProps) {
  // Excalidraw reads `initialData` once, so the first value is the one that counts.
  const [initialData] = useState(() => toInitialData(initialScene));
  const gone = useRef(false);
  const announcedCanvas = useRef<CanvasApi | undefined>(undefined);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  // The dock's state as the editor has it, for the canvas API and the dock watch.
  const dockRef = useRef(dock);
  dockRef.current = dock;
  const dockWatch = useRef<DockWatch | undefined>(undefined);
  const pinned = dock?.pinned ?? false;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the pin changes.
  useEffect(() => dockWatch.current?.refresh(), [pinned]);
  // Items Excalidraw added by itself while the library panel was closed are kept by the panel,
  // so it is opened for them. Not at once: Excalidraw's "Add to library" sets its view state
  // after the library has changed, from the state it had before, which would close it again.
  const library = useMemo(
    () => createLibraryHub(() => setTimeout(() => announcedCanvas.current?.openLibrary(), 0)),
    [],
  );

  // The canvas menu's items that the toolbar's More tools menu also offers (D-115).
  const root = useRef<HTMLDivElement>(null);
  const moreTools = useMemo(() => moreToolsItems(menuItems), [menuItems]);

  // Excalidraw renders its menu button without a name; it gets one after every render (UI-8).
  useLayoutEffect(() => nameMenuButton());

  // A layout effect is cleaned up before Excalidraw, further down the tree, unmounts and
  // destroys its scene. From then on the canvas API reports that it is gone.
  useLayoutEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      dockWatch.current?.stop();
      dockWatch.current = undefined;
      hideCanvasFromTests(announcedCanvas.current);
    };
  }, []);

  const handleApi = useCallback(
    (api: ExcalidrawImperativeAPI) => {
      // Sheets show what crosses their edge instead of hiding it (SHT-6): the part outside is
      // dimmed by Triya Board's own overlay, so a frame must not cut its content off. Excalidraw
      // goes back to clipping whenever it loads a scene, so this is watched for as long as the
      // canvas lives. The check is one comparison; it costs nothing on the pointer-move path.
      api.onChange((_elements, appState) => {
        if (appState.frameRendering.clip && !gone.current) {
          api.updateFrameRendering({ clip: false });
        }
        dockWatch.current?.changed();
      });
      const canvas = createCanvasApi(api, () => gone.current, CANVAS_TOOLS, library, {
        pinned: () => dockRef.current?.pinned ?? false,
      });
      dockWatch.current?.stop();
      dockWatch.current = watchDock(
        canvas,
        (tab) => dockRef.current?.onTab(tab),
        // The library is Triya Board's panel (ARCHITECTURE §10.5). Excalidraw opens its own tab
        // after a library file is dropped on the canvas, and by its keyboard shortcut: that tab
        // offers the online library (PRV-1), so the dock shows the app's tab instead.
        () => {
          if (gone.current) return;
          api.updateScene({
            appState: { openSidebar: { name: DOCK_SIDEBAR, tab: sidebarTab("library") } },
          });
        },
      );
      let announced = false;
      const announce = () => {
        if (announced || gone.current) return;
        announced = true;
        stop();
        announcedCanvas.current = canvas;
        nameMenuButton();
        exposeCanvasToTests(canvas);
        onReadyRef.current?.(canvas);
      };
      // The canvas is ready once the initial scene has been applied, which Excalidraw reports by
      // clearing `isLoading`. Until then this check runs on every change; afterwards it is gone.
      const stop = api.onChange((_elements, appState) => {
        if (!appState.isLoading) announce();
      });
      if (!api.getAppState().isLoading) announce();
    },
    [library],
  );

  return (
    <div ref={root} className="triya-canvas" data-testid="board-canvas">
      <Excalidraw
        {...LOCKDOWN_PROPS}
        UIOptions={UI_OPTIONS}
        theme={theme}
        initialData={initialData}
        viewModeEnabled={readOnly}
        name={name}
        generateIdForFile={generateIdForFile}
        excalidrawAPI={handleApi}
        onLibraryChange={library.changed}
        renderTopRightUI={topRight ? () => <>{topRight}</> : undefined}
        handleKeyboardGlobally
      >
        <MainMenu>
          {CANVAS_MENU_GROUPS.map((group) => (
            <CanvasMenuGroupItems key={group} group={group} items={menuItems ?? []} />
          ))}
        </MainMenu>
        {footer ? <Footer>{footer}</Footer> : null}
        <MoreTools items={moreTools} root={root} />
        {canvasLayer}
        <Dock content={dock} />
      </Excalidraw>
    </div>
  );
}
