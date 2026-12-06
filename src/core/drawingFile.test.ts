import { describe, expect, it } from "vitest";
import {
  ExcalidrawFileError,
  parseExcalidrawFile,
  serialiseExcalidrawFile,
  titleFromFileName,
} from "./drawingFile";
import { isExcalidrawFileName } from "./drawingFileName";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

const scene = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: "excalidraw",
    version: 2,
    source: "https://excalidraw.com",
    elements: [
      { id: "r", type: "rectangle", x: 0, y: 0, width: 10, height: 10, isDeleted: false },
      { id: "t", type: "text", text: "Pump P-101" },
      { id: "gone", type: "ellipse", isDeleted: true },
      { id: "i", type: "image", fileId: "file-1" },
    ],
    appState: {
      viewBackgroundColor: "#fdf6e3",
      gridSize: 20,
      scrollX: 500,
      scrollY: -200,
      zoom: { value: 2 },
      selectedElementIds: { r: true },
      collaborators: {},
    },
    files: {
      "file-1": { id: "file-1", dataURL: PNG, mimeType: "image/png", created: 1 },
      unused: { id: "unused", dataURL: PNG, mimeType: "image/png", created: 1 },
    },
    ...overrides,
  });

describe("reading a plain .excalidraw file (EXP-5)", () => {
  it("takes the drawing, without deleted shapes", () => {
    const parsed = parseExcalidrawFile(scene());
    expect(parsed.elements.map((element) => element.id)).toEqual(["r", "t", "i"]);
  });

  it("keeps the saved part of the app state and drops the scroll position and session state", () => {
    expect(parseExcalidrawFile(scene()).appState).toEqual({
      viewBackgroundColor: "#fdf6e3",
      gridSize: 20,
    });
    expect(parseExcalidrawFile(scene({ appState: undefined })).appState).toEqual({});
  });

  it("takes the images the shapes use, and only those", () => {
    expect(parseExcalidrawFile(scene()).files).toEqual([
      { id: "file-1", dataURL: PNG, mimeType: "image/png" },
    ]);
  });

  it("opens a drawing whose image data is missing or is not embedded data", () => {
    expect(parseExcalidrawFile(scene({ files: undefined })).files).toEqual([]);
    const remote = { "file-1": { dataURL: "https://example.com/a.png", mimeType: "image/png" } };
    expect(parseExcalidrawFile(scene({ files: remote })).files).toEqual([]);
  });

  it("opens an empty drawing", () => {
    expect(parseExcalidrawFile('{"type":"excalidraw","elements":[]}')).toEqual({
      elements: [],
      appState: {},
      files: [],
    });
  });

  it.each([
    ["text that is not JSON", "not json at all"],
    ["an empty file", ""],
    ["JSON that is not an object", "[1,2,3]"],
    ["JSON of another kind", '{"type":"something-else","elements":[]}'],
    ["a file without elements", '{"type":"excalidraw"}'],
    ["elements that are not a list", '{"type":"excalidraw","elements":{}}'],
    ["a shape without an id", '{"type":"excalidraw","elements":[{"type":"rectangle"}]}'],
    ["a shape that is not an object", '{"type":"excalidraw","elements":["x"]}'],
    ["an Excalidraw library", '{"type":"excalidrawlib","libraryItems":[]}'],
  ])("refuses %s", (_name, text) => {
    expect(() => parseExcalidrawFile(text)).toThrow(ExcalidrawFileError);
  });

  it("says so when the file is a library", () => {
    expect(() => parseExcalidrawFile('{"type":"excalidrawlib"}')).toThrow(/library/);
  });
});

describe("the title of an opened file", () => {
  it("is the file name without its extension", () => {
    expect(titleFromFileName("Pump room.excalidraw")).toBe("Pump room");
    expect(titleFromFileName("Pump room.EXCALIDRAW")).toBe("Pump room");
    expect(titleFromFileName("layout.excalidraw.json")).toBe("layout");
    expect(titleFromFileName("layout.json")).toBe("layout");
    expect(titleFromFileName("C:\\sketches\\P&ID v2.excalidraw")).toBe("P&ID v2");
    expect(titleFromFileName("a/b/c.excalidraw")).toBe("c");
  });

  it("falls back to 'Untitled sketch' and is cut to a sane length", () => {
    expect(titleFromFileName(".excalidraw")).toBe("Untitled sketch");
    expect(titleFromFileName("")).toBe("Untitled sketch");
    expect(titleFromFileName(`${"x".repeat(300)}.excalidraw`)).toHaveLength(120);
  });
});

describe("which dropped files are drawings", () => {
  it("goes by the file name", () => {
    expect(isExcalidrawFileName("a.excalidraw")).toBe(true);
    expect(isExcalidrawFileName("a.EXCALIDRAW")).toBe(true);
    expect(isExcalidrawFileName("a.excalidraw.json")).toBe(true);
    expect(isExcalidrawFileName("a.excalidrawlib")).toBe(false);
    expect(isExcalidrawFileName("a.png")).toBe(false);
    expect(isExcalidrawFileName("a.json")).toBe(true);
    expect(isExcalidrawFileName("a.svg")).toBe(false);
    expect(isExcalidrawFileName("excalidraw")).toBe(false);
  });
});

describe("a frozen revision's file (ARCHITECTURE §5.2)", () => {
  const elements = [
    { id: "r", type: "rectangle", x: 0, y: 0, width: 10, height: 10 },
    { id: "gone", type: "ellipse", isDeleted: true },
    { id: "i", type: "image", fileId: "file-1" },
  ];
  const appState = { viewBackgroundColor: "#ffffff", scrollX: 40, scrollY: -8, zoom: { value: 2 } };

  it("is a standard Excalidraw document without image data or deleted elements", () => {
    const document = JSON.parse(serialiseExcalidrawFile({ elements, appState }));
    expect(document).toMatchObject({ type: "excalidraw", version: 2, files: {} });
    expect(document.elements.map((element: { id: string }) => element.id)).toEqual(["r", "i"]);
    expect(document.appState).toEqual(appState);
  });

  it("reads back as the same drawing, with its view when asked for", () => {
    const text = serialiseExcalidrawFile({ elements, appState });
    const kept = parseExcalidrawFile(text, { keepView: true });
    expect(kept.elements).toEqual([elements[0], elements[2]]);
    expect(kept.appState).toEqual(appState);
    expect(kept.files).toEqual([]);
    expect(parseExcalidrawFile(text).appState).toEqual({ viewBackgroundColor: "#ffffff" });
  });

  it("keeps nothing of the session in the saved app state", () => {
    const document = JSON.parse(
      serialiseExcalidrawFile({
        elements,
        appState: { ...appState, selectedElementIds: { r: true } } as never,
      }),
    );
    expect(document.appState).toEqual(appState);
  });
});
