import { MainMenu } from "@excalidraw/excalidraw";
import type { RefObject } from "react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/ui/icons";
import type { CanvasMenuItem } from "./BoardCanvas";
import { closeMoreTools, watchMoreTools } from "./moreToolsMenu";

export interface MoreToolsProps {
  /** The entries to offer, already chosen with `moreToolsItems`. */
  readonly items: readonly CanvasMenuItem[];
  /** The canvas's own container, where the toolbar is. */
  readonly root: RefObject<HTMLElement | null>;
}

/**
 * Triya Board's entries at the top of the toolbar's More tools menu, above Excalidraw's own and
 * apart from them by a line (IN-1, D-115). They are the canvas menu's items, drawn with
 * Excalidraw's own menu item, so they look like the rest of the menu. Render it inside
 * `<Excalidraw>`.
 */
export function MoreTools({ items, root }: MoreToolsProps) {
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const wanted = items.length > 0;

  useEffect(() => {
    const container = root.current;
    if (!wanted || !container) return;
    // A place of Triya Board's own at the top of the list, made again each time the menu opens.
    const own = document.createElement("div");
    own.className = "triya-more-tools";
    const stop = watchMoreTools(container, (list) => {
      if (list) list.prepend(own);
      else own.remove();
      setPlace(list ? own : null);
    });
    return () => {
      stop();
      own.remove();
      setPlace(null);
    };
  }, [wanted, root]);

  // While the menu is open, what Triya Board shows under the toolbar steps aside for it
  // (the first-use cue, in tools.css).
  useEffect(() => {
    if (!place) return;
    const html = document.documentElement;
    html.dataset.moreTools = "open";
    return () => {
      delete html.dataset.moreTools;
    };
  }, [place]);

  if (!place) return null;
  return createPortal(
    <>
      {items.map((item) => (
        <MainMenu.Item
          key={item.id}
          className="triya-menu-item"
          data-testid={`more-tools-${item.id}`}
          icon={<Icon name={item.icon} />}
          shortcut={item.shortcut}
          onSelect={() => {
            if (root.current) closeMoreTools(root.current);
            item.onSelect();
          }}
        >
          {item.label}
        </MainMenu.Item>
      ))}
      <MainMenu.Separator />
    </>,
    place,
  );
}
