import { describe, expect, it, vi } from "vitest";
import type { SceneElement } from "@/core/sheets";
import type { PrintRuntime } from "./printTools";
import { createPrintTools, declaredFaces, firstSourceUrl, readTextStyle } from "./printTools";

const ORIGIN = "https://app.test";

const face = (family: string, ownSource: string | undefined, unicodeRange = "U+0-10FFFF") =>
  ({ family, unicodeRange, ownSource }) as unknown as FontFace;

const fontSet = (faces: FontFace[], load = vi.fn(async () => [])) => ({
  forEach: (visit: (face: FontFace) => void) => faces.forEach(visit),
  load,
});

/** Excalidraw's drawing of one line of text, as far as the tools read it. */
const svgWithText = (attributes: Record<string, string> | null) =>
  ({
    querySelector: () => attributes && { getAttribute: (name: string) => attributes[name] ?? null },
  }) as unknown as SVGSVGElement;

function runtime(overrides: Partial<PrintRuntime> = {}): PrintRuntime {
  return {
    exportSvg: async () => svgWithText({ "font-family": "Nunito, Segoe UI Emoji", y: "100.4" }),
    sampleText: (fontFamily, fontSize) =>
      ({
        id: "sample",
        type: "text",
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        lineHeight: 1.35,
        fontFamily,
        fontSize,
      }) as SceneElement,
    fonts: fontSet([]),
    measure: (font, text) => text.length * Number.parseFloat(font),
    read: async () => new Uint8Array([1, 2, 3]),
    origin: ORIGIN,
    ...overrides,
  };
}

const NO_CANVAS = {
  renderSheetImage: async () => ({ bytes: new Uint8Array(), width: 1, height: 1 }),
  file: () => undefined,
};

describe("font files of the canvas", () => {
  it("finds the file a font face was declared with", () => {
    expect(firstSourceUrl('url("/fonts/Nunito/a.woff2") format("woff2")')).toBe(
      "/fonts/Nunito/a.woff2",
    );
    expect(firstSourceUrl("local(Arial), url(/b.woff2)")).toBe("/b.woff2");
    expect(firstSourceUrl("local(Arial)")).toBeUndefined();
  });

  it("lists the faces declared on the app's own origin, with their characters", () => {
    const faces = declaredFaces(
      fontSet([
        face('"Lilita One"', "url(/fonts/Lilita/l.woff2)", "U+0-FF, U+131"),
        face("Cascadia", `url(${ORIGIN}/fonts/Cascadia/c.woff2) format('woff2')`),
        // Not from the guard, from elsewhere, or not a file: none of these can be read.
        face("System", undefined),
        face("Other", "url(https://elsewhere.test/o.woff2)"),
        face("Inline", "url(data:font/woff2;base64,AAAA)"),
      ]),
      ORIGIN,
    );
    expect(faces).toEqual([
      {
        family: "Lilita One",
        url: `${ORIGIN}/fonts/Lilita/l.woff2`,
        unicodeRange: "U+0-FF, U+131",
      },
      { family: "Cascadia", url: `${ORIGIN}/fonts/Cascadia/c.woff2`, unicodeRange: "" },
    ]);
  });
});

describe("how the canvas sets a font", () => {
  it("is read from Excalidraw's own drawing of a sample line", async () => {
    const asked: unknown[] = [];
    const style = await readTextStyle(6, {
      ...runtime(),
      exportSvg: async (request) => {
        asked.push(request);
        return svgWithText({ "font-family": "Nunito, Segoe UI Emoji", y: "100.4" });
      },
    });
    // The first baseline of a 100 px line with line height 1.35 is at (135 + 100 × b) ÷ 2.
    expect(style?.fontFamily).toBe("Nunito, Segoe UI Emoji");
    expect(style?.baseline).toBeCloseTo(0.658, 6);
    expect(asked).toMatchObject([{ elements: [{ fontFamily: 6, fontSize: 100 }] }]);
  });

  it("is unknown when the drawing has no text in it", async () => {
    expect(
      await readTextStyle(6, { ...runtime(), exportSvg: async () => svgWithText(null) }),
    ).toBeUndefined();
  });
});

describe("the text tools", () => {
  const texts = [
    { id: "a", type: "text", x: 0, y: 0, width: 1, height: 1, fontFamily: 6, text: "Pump" },
    { id: "b", type: "text", x: 0, y: 0, width: 1, height: 1, fontFamily: 6, text: "up №" },
    { id: "c", type: "rectangle", x: 0, y: 0, width: 1, height: 1 },
  ] as SceneElement[];

  it("has the browser fetch the font pieces for the characters in use, once for each family", async () => {
    const load = vi.fn(async () => []);
    const exportSvg = vi.fn(async () =>
      svgWithText({ "font-family": "Nunito, Segoe UI Emoji", y: "100.4" }),
    );
    const tools = createPrintTools(runtime({ fonts: fontSet([], load), exportSvg }), NO_CANVAS);
    const styles = await tools.text.prepare(texts);
    expect([...styles.keys()]).toEqual([6]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith("16px Nunito, Segoe UI Emoji", "Pump №");
    // How a family is set is asked of Excalidraw once, however often text is prepared.
    await tools.text.prepare(texts);
    expect(exportSvg).toHaveBeenCalledTimes(1);
  });

  it("goes on when a font piece cannot be fetched: the text is then drawn as a picture", async () => {
    const load = vi.fn(async () => Promise.reject(new Error("offline")));
    const tools = createPrintTools(runtime({ fonts: fontSet([], load) }), NO_CANVAS);
    await expect(tools.text.prepare(texts)).resolves.toBeInstanceOf(Map);
  });

  it("reads font files from the app's own origin and from nowhere else (PRV-1)", async () => {
    const read = vi.fn(async () => new Uint8Array([9]));
    const tools = createPrintTools(runtime({ read }), NO_CANVAS);
    await expect(tools.text.loadFont(`${ORIGIN}/fonts/a.woff2`)).resolves.toEqual(
      new Uint8Array([9]),
    );
    await expect(tools.text.loadFont("https://elsewhere.test/a.woff2")).rejects.toThrow(
      "only read from the app itself",
    );
    expect(read).toHaveBeenCalledTimes(1);
  });
});
