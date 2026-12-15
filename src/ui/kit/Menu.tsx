import "./kit.css";
import type { KeyboardEvent, RefObject } from "react";
import { useCallback, useRef } from "react";
import type { IconName } from "@/ui/icons";
import { Icon } from "@/ui/icons";
import { Popover } from "./Popover";
import { moveIndex, rovingKey } from "./roving";

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName;
  /** Shown on the right, like Excalidraw's own menu: "Ctrl+Shift+E". */
  readonly shortcut?: string;
  readonly disabled?: boolean;
  /** Why it is disabled, said under the label (REDESIGN.md §1.3). */
  readonly reason?: string;
  readonly danger?: boolean;
  readonly onSelect: () => void;
}

export interface MenuGroup {
  /** A small heading over the group: Board, Insert, Output. */
  readonly label?: string;
  readonly items: readonly MenuItem[];
}

/**
 * A menu anchored to its button (UI-2): icons on every item, groups with headings, shortcut
 * hints, arrow keys, Home and End, Escape. Choosing an item closes the menu first, then acts.
 * Where the window cannot hold it next to its button, it becomes a sheet (Popover).
 */
export function Menu({
  anchor,
  label,
  groups,
  onClose,
  align,
  point,
  testId,
}: {
  readonly anchor: RefObject<HTMLElement | null>;
  readonly label: string;
  readonly groups: readonly MenuGroup[];
  readonly onClose: () => void;
  readonly align?: "start" | "end";
  /** Opens at this point instead of at the anchor: a right-click menu (Popover). */
  readonly point?: { readonly x: number; readonly y: number };
  readonly testId?: string;
}) {
  const items = groups.flatMap((group) => group.items);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const firstEnabled = moveIndex(-1, items.length, "first", (i) => !!items[i]?.disabled);
  const initialFocus = useCallback(() => buttons.current[firstEnabled] ?? null, [firstEnabled]);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const move = rovingKey(event.key, "vertical");
    if (!move) return;
    event.preventDefault();
    buttons.current[moveIndex(index, items.length, move, (i) => !!items[i]?.disabled)]?.focus();
  };

  let index = -1;
  return (
    <Popover
      anchor={anchor}
      label={label}
      onClose={onClose}
      align={align}
      point={point}
      role="menu"
      testId={testId}
      initialFocus={initialFocus}
    >
      {groups.map((group, groupIndex) => (
        // biome-ignore lint/a11y/useSemanticElements: a menu group is role="group" (WAI-ARIA menu pattern), not a form fieldset.
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: groups are fixed for an open menu.
          key={groupIndex}
          role="group"
          aria-label={group.label}
          className="tb-menu__group"
        >
          {group.label ? (
            <div className="tb-menu__heading" aria-hidden="true">
              {group.label}
            </div>
          ) : null}
          {group.items.map((item) => {
            index += 1;
            const at = index;
            return (
              <button
                key={item.id}
                ref={(element) => {
                  buttons.current[at] = element;
                }}
                type="button"
                role="menuitem"
                tabIndex={at === firstEnabled ? 0 : -1}
                className="tb-menu__item"
                data-danger={item.danger || undefined}
                data-testid={`menu-${item.id}`}
                disabled={item.disabled}
                onKeyDown={(event) => onKeyDown(event, at)}
                onClick={() => {
                  onClose();
                  item.onSelect();
                }}
              >
                <span className="tb-menu__icon">
                  {item.icon ? <Icon name={item.icon} /> : null}
                </span>
                <span className="tb-menu__text">
                  <span>{item.label}</span>
                  {item.disabled && item.reason ? (
                    <span className="tb-menu__reason">{item.reason}</span>
                  ) : null}
                </span>
                {item.shortcut ? <kbd className="tb-menu__shortcut">{item.shortcut}</kbd> : null}
              </button>
            );
          })}
        </div>
      ))}
    </Popover>
  );
}
