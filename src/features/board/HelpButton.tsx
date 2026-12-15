import "./help.css";
import { useRef, useState } from "react";
import type { CanvasMenuItem } from "@/excalidraw";
import { Icon } from "@/ui/icons";
import { Menu } from "@/ui/kit/Menu";
import { Tooltip } from "@/ui/kit/Tooltip";

export interface HelpButtonProps {
  /** The canvas menu's Help group: the same items, in the same order (HELP-2). */
  readonly items: readonly CanvasMenuItem[];
}

/**
 * The help button at the right end of the bottom row (HELP-2, DECISIONS D-101), where
 * Excalidraw's own "?" was: a menu with Triya Board's help page, Excalidraw's keyboard shortcuts
 * for reference, Report bugs and About. Excalidraw's button is hidden while this one is there
 * (help.css); the ? key still opens Excalidraw's shortcuts.
 */
export function HelpButton({ items }: HelpButtonProps) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tooltip text="Help">
        <button
          ref={button}
          type="button"
          className="tb-icon-button tb-help-button"
          data-testid="help-button"
          aria-label="Help"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((shown) => !shown)}
        >
          <Icon name="help" />
        </button>
      </Tooltip>
      {open ? (
        <Menu
          anchor={button}
          label="Help"
          align="end"
          testId="help-menu"
          onClose={() => setOpen(false)}
          groups={[
            {
              items: items.map(({ id, label, icon, shortcut, onSelect }) => ({
                id,
                label,
                icon,
                shortcut,
                onSelect,
              })),
            },
          ]}
        />
      ) : null}
    </>
  );
}
