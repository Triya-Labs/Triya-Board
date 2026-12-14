import { LONG_PRESS_MS, LONG_PRESS_SLOP_PX } from "@/core/limits";

/**
 * A long press by finger or pencil: the pointer stays down, without moving more than a few
 * pixels, for LONG_PRESS_MS. Used by the tooltip, so a label hidden behind an icon can be read
 * without a mouse to hover with.
 */
export class LongPress {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private start: { x: number; y: number } | undefined;

  constructor(
    private readonly onLongPress: () => void,
    private readonly delay = LONG_PRESS_MS,
  ) {}

  down(x: number, y: number): void {
    this.cancel();
    this.start = { x, y };
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.onLongPress();
    }, this.delay);
  }

  move(x: number, y: number): void {
    if (!this.start) return;
    if (Math.hypot(x - this.start.x, y - this.start.y) > LONG_PRESS_SLOP_PX) this.cancel();
  }

  cancel(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.start = undefined;
  }
}
