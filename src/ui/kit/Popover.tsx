import "./kit.css";
import type { ReactNode, RefObject } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { focusables } from "./focus";
import { pushLayer, restoreFocus } from "./layers";
import type { Placement } from "./place";
import { placePopover } from "./place";

export interface PopoverProps {
  /** The control it opens from. It gets the keyboard back when the popover closes. */
  readonly anchor: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  /** The popover's accessible name. */
  readonly label: string;
  readonly children: ReactNode;
  /** Which edge of the anchor it lines up with. */
  readonly align?: "start" | "end";
  /**
   * Opens at this point of the window instead of at the anchor, as a desktop's right-click menu
   * does. The anchor still gets the keyboard back.
   */
  readonly point?: { readonly x: number; readonly y: number };
  /** dialog: free content. menu: used by <Menu>. */
  readonly role?: "dialog" | "menu";
  readonly testId?: string;
  /** Where the keyboard goes on open; by default the first control inside. */
  readonly initialFocus?: () => HTMLElement | null;
}

/**
 * A panel anchored to the control that opened it: below it, else above, kept inside the
 * window; a sheet at the bottom of the screen where neither fits (place.ts). Escape, a press
 * outside, or the anchor again closes it, and the keyboard goes back to the anchor. Rendered
 * open: the caller decides when it is shown.
 */
export function Popover({
  anchor,
  onClose,
  label,
  children,
  align = "start",
  point,
  role = "dialog",
  testId,
  initialFocus,
}: PopoverProps) {
  const panel = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  const pointX = point?.x;
  const pointY = point?.y;
  useLayoutEffect(() => {
    const place = () => {
      const element = panel.current;
      const from = anchor.current;
      if (!element || !from) return;
      const box =
        pointX !== undefined && pointY !== undefined
          ? { left: pointX, top: pointY, width: 0, height: 0 }
          : from.getBoundingClientRect();
      setPlacement(
        placePopover(
          { left: box.left, top: box.top, width: box.width, height: box.height },
          { width: element.offsetWidth, height: element.offsetHeight },
          { width: window.innerWidth, height: window.innerHeight },
          align,
        ),
      );
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor, align, pointX, pointY]);

  // The keyboard goes in once the popover is placed: while it is measured it is hidden, and a
  // hidden element cannot take focus.
  const placed = placement !== null;
  const focusedOnce = useRef(false);
  useEffect(() => {
    if (!placed || focusedOnce.current) return;
    focusedOnce.current = true;
    const element = panel.current;
    const target = initialFocus?.() ?? (element ? focusables(element)[0] : undefined) ?? element;
    target?.focus({ preventScroll: true });
  }, [placed, initialFocus]);

  useEffect(() => {
    // Read the anchor now: it is what the keyboard returns to.
    const opener = anchor.current;
    const pop = pushLayer({
      element: () => panel.current,
      onEscape: () => close.current(),
      opener,
    });
    const outside = (event: PointerEvent) => {
      const node = event.target as Node | null;
      if (!node || panel.current?.contains(node) || anchor.current?.contains(node)) return;
      close.current();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => {
      pop();
      document.removeEventListener("pointerdown", outside, true);
      restoreFocus({ opener, fallback: null });
    };
  }, [anchor]);

  const style =
    placement?.kind === "anchored" ? { left: placement.left, top: placement.top } : undefined;
  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: the role is dialog or menu (a prop); it only keeps keys from the canvas.
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: same: the role comes from a prop, and both roles take a label.
    <div
      data-prevent-outside-click
      ref={panel}
      role={role}
      aria-label={label}
      tabIndex={-1}
      className="tb-popover"
      data-placement={
        placement === null ? "measuring" : placement.kind === "sheet" ? "sheet" : placement.side
      }
      data-testid={testId}
      style={style}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
}
