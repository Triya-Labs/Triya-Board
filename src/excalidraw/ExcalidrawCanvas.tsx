import "@excalidraw/excalidraw/index.css";
import "./lockdown.css";
import "./canvas.css";
import { Excalidraw, MainMenu } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useCallback } from "react";
import type { BoardCanvasProps } from "./BoardCanvas";
import { createCanvasApi } from "./canvasApi";
import { LOCKDOWN_PROPS } from "./lockdown";
import { exposeCanvasToTests } from "./testHook";

/**
 * The configured Excalidraw editor. This module, and only this module, pulls in the Excalidraw
 * runtime; it is loaded lazily through `BoardCanvas`.
 */
export default function ExcalidrawCanvas({ theme, menuItems, onReady }: BoardCanvasProps) {
  const handleApi = useCallback(
    (api: ExcalidrawImperativeAPI) => {
      const canvas = createCanvasApi(api);
      exposeCanvasToTests(canvas);
      onReady?.(canvas);
    },
    [onReady],
  );

  return (
    <div className="triya-canvas" data-testid="board-canvas">
      <Excalidraw
        {...LOCKDOWN_PROPS}
        theme={theme}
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
      </Excalidraw>
    </div>
  );
}
