import { describe, expect, it } from "vitest";
import { PHONE_MAX_SHORT_SIDE_PX } from "./limits";
import { isPhoneViewport } from "./viewport";

describe("isPhoneViewport (PRD §2)", () => {
  it("treats common phones as phones in both orientations", () => {
    expect(isPhoneViewport({ width: 390, height: 844 })).toBe(true);
    expect(isPhoneViewport({ width: 844, height: 390 })).toBe(true);
    expect(isPhoneViewport({ width: 430, height: 932 })).toBe(true);
  });

  it("does not treat tablets as phones in either orientation", () => {
    expect(isPhoneViewport({ width: 744, height: 1133 })).toBe(false); // iPad mini
    expect(isPhoneViewport({ width: 810, height: 1080 })).toBe(false); // iPad
    expect(isPhoneViewport({ width: 1080, height: 810 })).toBe(false);
  });

  it("does not treat desktops and laptops as phones", () => {
    expect(isPhoneViewport({ width: 1280, height: 720 })).toBe(false);
    expect(isPhoneViewport({ width: 1366, height: 650 })).toBe(false);
  });

  it("puts the boundary exactly at the limit", () => {
    expect(isPhoneViewport({ width: PHONE_MAX_SHORT_SIDE_PX - 1, height: 2000 })).toBe(true);
    expect(isPhoneViewport({ width: PHONE_MAX_SHORT_SIDE_PX, height: 2000 })).toBe(false);
  });
});
