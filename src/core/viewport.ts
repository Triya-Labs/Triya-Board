import { PHONE_MAX_SHORT_SIDE_PX } from "./limits";

export interface ViewportSize {
  readonly width: number;
  readonly height: number;
}

/**
 * True when the viewport is too small for Triya Board. Phones are not a target (PRD §2): the app
 * shows a notice and builds no phone layout. The shorter side decides, so a phone held sideways
 * still counts and a tablet in either orientation does not.
 */
export function isPhoneViewport({ width, height }: ViewportSize): boolean {
  return Math.min(width, height) < PHONE_MAX_SHORT_SIDE_PX;
}
