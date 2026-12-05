import { describe, expect, it } from "vitest";
import type { FontSet } from "./textMeasurer";
import { createTextMeasurer } from "./textMeasurer";

/** A font set in which fonts arrive when the test says so. */
function fakeFonts(loaded = false) {
  const state = { loaded, checks: 0, throwOnCheck: false, fail: false };
  const pending: { text: string | undefined; settle: () => void }[] = [];
  const fonts: FontSet = {
    check(_font, _text) {
      state.checks += 1;
      if (state.throwOnCheck) throw new Error("Cannot tell");
      return state.loaded;
    },
    load(_font, text) {
      return new Promise((resolve, reject) => {
        pending.push({
          text,
          settle: () => (state.fail ? reject(new Error("offline")) : resolve([])),
        });
      });
    },
  };
  return {
    fonts,
    state,
    pending,
    /** The fetches that were started finish. */
    async arrive() {
      state.loaded = true;
      for (const fetch of pending.splice(0)) fetch.settle();
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

function measurer(fake: ReturnType<typeof fakeFonts>) {
  const laidOut: string[] = [];
  const text = createTextMeasurer({
    fontName: "Nunito",
    fonts: fake.fonts,
    layOut: (value, fontSize) => {
      laidOut.push(`${fontSize}:${value}`);
      const factor = fake.state.loaded ? 0.5 : 0.7;
      return { width: value.length * fontSize * factor, height: fontSize * 1.35, lineHeight: 1.35 };
    },
  });
  return { text, laidOut };
}

describe("createTextMeasurer", () => {
  it("measures at once when the font for the text is there", () => {
    const { text, laidOut } = measurer(fakeFonts(true));
    expect(text.measure("TITLE", 10)).toEqual({ width: 25, height: 13.5, lineHeight: 1.35 });
    expect(laidOut).toEqual(["10:TITLE"]);
  });

  it("remembers a size, per text and font size", () => {
    const fake = fakeFonts(true);
    const { text, laidOut } = measurer(fake);
    const first = text.measure("TITLE", 10);
    expect(text.measure("TITLE", 10)).toBe(first);
    text.measure("TITLE", 20);
    text.measure("Title", 10);
    expect(laidOut).toEqual(["10:TITLE", "20:TITLE", "10:Title"]);
    // And asks the browser about a text's font only once.
    expect(fake.state.checks).toBe(2);
  });

  it("does not measure while the font is on its way, fetches it, and says when it is there", async () => {
    const fake = fakeFonts(false);
    const { text, laidOut } = measurer(fake);
    let ready = 0;
    text.onReady(() => {
      ready += 1;
    });
    expect(text.measure("Pump room", 12)).toBeUndefined();
    expect(text.measure("Pump room", 12)).toBeUndefined();
    expect(laidOut).toEqual([]);
    // One fetch, for the characters of that text.
    expect(fake.pending.map((fetch) => fetch.text)).toEqual(["Pump room"]);
    expect(ready).toBe(0);

    await fake.arrive();
    expect(ready).toBe(1);
    expect(text.measure("Pump room", 12)).toMatchObject({ width: 54, lineHeight: 1.35 });
  });

  it("forgets sizes taken before a piece of the font arrived", async () => {
    const fake = fakeFonts(true);
    const { text } = measurer(fake);
    const latin = text.measure("Pump", 10);
    expect(latin?.width).toBe(20);
    fake.state.loaded = false;
    expect(text.measure("Насос", 10)).toBeUndefined();
    await fake.arrive();
    // Everything is measured again, since the browser may now draw it differently.
    expect(text.measure("Pump", 10)).not.toBe(latin);
    expect(text.measure("Pump", 10)).toEqual(latin);
  });

  it("measures in whatever font there is when the fetch fails", async () => {
    const fake = fakeFonts(false);
    fake.state.fail = true;
    const { text } = measurer(fake);
    let ready = 0;
    text.onReady(() => {
      ready += 1;
    });
    expect(text.measure("Pump", 10)).toBeUndefined();
    for (const fetch of fake.pending.splice(0)) fetch.settle();
    await Promise.resolve();
    await Promise.resolve();
    expect(ready).toBe(1);
    expect(text.measure("Pump", 10)?.width).toBe(28);
  });

  it("measures at once in a browser that cannot say whether a font is loaded", () => {
    const fake = fakeFonts(false);
    fake.state.throwOnCheck = true;
    const { text } = measurer(fake);
    expect(text.measure("Pump", 10)).toBeDefined();
    expect(fake.pending).toEqual([]);
  });

  it("stops telling a listener that has stopped listening", async () => {
    const fake = fakeFonts(false);
    const { text } = measurer(fake);
    let ready = 0;
    const stop = text.onReady(() => {
      ready += 1;
    });
    text.measure("Pump", 10);
    stop();
    await fake.arrive();
    expect(ready).toBe(0);
  });
});
