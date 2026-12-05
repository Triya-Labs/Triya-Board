import "@excalidraw/excalidraw/index.css";
import "./lockdown.css";
import "./canvas.css";
import { Excalidraw, Footer, MainMenu } from "@excalidraw/excalidraw";
import type {
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
} from "@excalidraw/excalidraw/types";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { sha256Hex } from "@/core/hash";
import type { BoardCanvasProps, InitialScene } from "./BoardCanvas";
import type { CanvasApi } from "./canvasApi";
import { createCanvasApi } from "./canvasApi";
import { storedFileToCanvasFile } from "./files";
import { LOCKDOWN_PROPS } from "./lockdown";
import { exposeCanvasToTests, hideCanvasFromTests } from "./testHook";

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
    appState: loaded.appState,
    files: Object.fromEntries(files.map((file) => [file.id, file])),
    scrollToContent: loaded.centreOnContent === true,
  } as unknown as ExcalidrawInitialDataState;
}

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
    const canvas = createCanvasApi(api, () => gone.current);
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
      </Excalidraw>
    </div>
  );
}
