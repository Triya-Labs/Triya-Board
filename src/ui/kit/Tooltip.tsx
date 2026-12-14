import "./kit.css";
import type { ReactNode } from "react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TOOLTIP_DELAY_MS, TOOLTIP_TOUCH_SHOW_MS } from "@/core/limits";
import { LongPress } from "./longPress";
import { placePopover } from "./place";

/**
 * A short hint next to a control: its name, its shortcut, its first step (UI-2). It shows on
 * hover with a mouse, on keyboard focus, and on a long press by finger or pencil, so nothing is
 * hover-only. It is never the only place a label lives: the control keeps its own accessible
 * name (an IconButton's `label`).
 */
export function Tooltip({
  text,
  shortcut,
  children,
}: {
  readonly text: string;
  readonly shortcut?: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const longPress = useRef<LongPress>(null);
  longPress.current ??= new LongPress(() => {
    setOpen(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), TOOLTIP_TOUCH_SHOW_MS);
  });

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      longPress.current?.cancel();
    },
    [],
  );

  useLayoutEffect(() => {
    if (!open || !anchor.current || !bubble.current) {
      setPosition(null);
      return;
    }
    const box = anchor.current.getBoundingClientRect();
    const placed = placePopover(
      { left: box.left, top: box.top, width: box.width, height: box.height },
      { width: bubble.current.offsetWidth, height: bubble.current.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    setPosition(
      placed.kind === "anchored" ? { left: placed.left, top: placed.top } : { left: 8, top: 8 },
    );
  }, [open]);

  const show = (delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), delay);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setOpen(false);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: listens to the pointer and focus events of the control inside it.
    <span
      ref={anchor}
      className="tb-tooltip-anchor"
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") show(TOOLTIP_DELAY_MS);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") hide();
      }}
      onPointerDown={(event) => {
        if (event.pointerType === "mouse") hide();
        else longPress.current?.down(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => longPress.current?.move(event.clientX, event.clientY)}
      onPointerUp={() => longPress.current?.cancel()}
      onPointerCancel={() => longPress.current?.cancel()}
      onFocus={(event) => {
        if (event.target.matches(":focus-visible")) show(0);
      }}
      onBlur={hide}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          hide();
        }
      }}
      aria-describedby={open ? id : undefined}
    >
      {children}
      {open
        ? createPortal(
            <span
              ref={bubble}
              id={id}
              role="tooltip"
              className="tb-tooltip"
              style={position ?? { visibility: "hidden", left: 0, top: 0 }}
            >
              <span>{text}</span>
              {shortcut ? <kbd className="tb-tooltip__shortcut">{shortcut}</kbd> : null}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
