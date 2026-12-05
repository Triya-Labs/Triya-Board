import { describe, expect, it } from "vitest";
import { checkFile, parseImports, resolveSpecifier } from "./layers.ts";

const rules = (file: string, source: string) => checkFile(file, source).map((v) => v.rule);

describe("parseImports", () => {
  it("finds static, side-effect, re-export, dynamic and require imports", () => {
    const source = [
      'import a from "a";',
      'import { b } from "b";',
      'import type { C } from "c";',
      'import "d.css";',
      'export { e } from "e";',
      'export type { F } from "f";',
      'export * from "g";',
      'const h = await import("h");',
      'const i = require("i");',
      "import {",
      "  j,",
      '} from "j";',
    ].join("\n");
    expect(parseImports(source)).toEqual([
      { specifier: "a", typeOnly: false, line: 1 },
      { specifier: "b", typeOnly: false, line: 2 },
      { specifier: "c", typeOnly: true, line: 3 },
      { specifier: "d.css", typeOnly: false, line: 4 },
      { specifier: "e", typeOnly: false, line: 5 },
      { specifier: "f", typeOnly: true, line: 6 },
      { specifier: "g", typeOnly: false, line: 7 },
      { specifier: "h", typeOnly: false, line: 8 },
      { specifier: "i", typeOnly: false, line: 9 },
      { specifier: "j", typeOnly: false, line: 10 },
    ]);
  });

  it("ignores imports inside comments and plain exports", () => {
    const source = [
      '// import x from "x";',
      "/*",
      ' import y from "y";',
      "*/",
      "export const z = 1;",
      'export function f() { return "from"; }',
    ].join("\n");
    expect(parseImports(source)).toEqual([]);
  });
});

describe("resolveSpecifier", () => {
  it("resolves the @/ alias and relative paths, and leaves packages alone", () => {
    expect(resolveSpecifier("src/app/App.tsx", "@/core/theme")).toBe("src/core/theme");
    expect(resolveSpecifier("src/features/board/EditorScreen.tsx", "../home/list")).toBe(
      "src/features/home/list",
    );
    expect(resolveSpecifier("src/core/a.ts", "./b")).toBe("src/core/b");
    expect(resolveSpecifier("src/core/a.ts", "react")).toBeNull();
  });
});

describe("rule 2: only src/excalidraw imports the Excalidraw runtime", () => {
  it("rejects a runtime import outside the adapter", () => {
    expect(
      rules(
        "src/features/board/EditorScreen.tsx",
        'import { Excalidraw } from "@excalidraw/excalidraw";',
      ),
    ).toEqual(["excalidraw-boundary"]);
    expect(rules("src/app/App.tsx", 'const m = await import("@excalidraw/excalidraw");')).toEqual([
      "excalidraw-boundary",
    ]);
    expect(rules("src/ui/x.ts", 'import "@excalidraw/excalidraw/index.css";')).toEqual([
      "excalidraw-boundary",
    ]);
    expect(
      rules("tests/e2e/x.spec.ts", 'import { exportToSvg } from "@excalidraw/excalidraw";'),
    ).toEqual(["excalidraw-boundary"]);
  });

  it("allows runtime imports inside the adapter and the bench page", () => {
    expect(
      rules(
        "src/excalidraw/ExcalidrawCanvas.tsx",
        'import { Excalidraw } from "@excalidraw/excalidraw";',
      ),
    ).toEqual([]);
    expect(
      rules("src/excalidraw/ExcalidrawCanvas.tsx", 'import "@excalidraw/excalidraw/index.css";'),
    ).toEqual([]);
    expect(rules("bench/main.tsx", 'import { Excalidraw } from "@excalidraw/excalidraw";')).toEqual(
      [],
    );
  });

  it("allows type-only imports anywhere", () => {
    expect(
      rules(
        "src/core/sheets.ts",
        'import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";',
      ),
    ).toEqual([]);
    expect(
      rules(
        "src/features/board/x.ts",
        'import type { AppState } from "@excalidraw/excalidraw/types";',
      ),
    ).toEqual([]);
  });
});

describe("rule 3: no deep imports into Excalidraw", () => {
  it("rejects a runtime deep import even inside the adapter", () => {
    expect(
      rules(
        "src/excalidraw/x.ts",
        'import { something } from "@excalidraw/excalidraw/dist/prod/index.js";',
      ),
    ).toEqual(["excalidraw-deep-import"]);
  });
});

describe("rule 1: src/core is pure", () => {
  it("rejects React, state, routing and storage libraries", () => {
    for (const pkg of ["react", "react-dom/client", "dexie", "zustand", "wouter"]) {
      expect(rules("src/core/x.ts", `import x from "${pkg}";`)).toContain("core-purity");
    }
  });

  it("rejects imports from other layers", () => {
    expect(rules("src/core/x.ts", 'import { y } from "@/storage/boards";')).toEqual([
      "core-purity",
    ]);
    expect(rules("src/core/x.ts", 'import { y } from "../ui/y";')).toEqual(["core-purity"]);
  });

  it("allows core-to-core imports and type-only imports", () => {
    expect(rules("src/core/x.ts", 'import { y } from "./y";')).toEqual([]);
    expect(rules("src/core/x.ts", 'import { y } from "@/core/y";')).toEqual([]);
    expect(rules("src/core/x.ts", 'import type { Y } from "@/excalidraw";')).toEqual([]);
  });
});

describe("rule 4: features do not import each other's internals", () => {
  it("rejects reaching into another feature", () => {
    expect(
      rules("src/features/home/Home.tsx", 'import { x } from "@/features/board/EditorScreen";'),
    ).toEqual(["feature-internals"]);
    expect(
      rules("src/features/home/Home.tsx", 'import { x } from "../board/EditorScreen";'),
    ).toEqual(["feature-internals"]);
    expect(rules("src/app/App.tsx", 'import { x } from "@/features/board/EditorScreen";')).toEqual([
      "feature-internals",
    ]);
  });

  it("allows a feature's entry point and a feature's own files", () => {
    expect(rules("src/features/home/Home.tsx", 'import { x } from "@/features/board";')).toEqual(
      [],
    );
    expect(rules("src/app/App.tsx", 'import { x } from "@/features/board/index";')).toEqual([]);
    expect(rules("src/features/board/index.ts", 'export { x } from "./EditorScreen";')).toEqual([]);
  });
});

describe("rule 5: only src/storage imports Dexie", () => {
  it("rejects Dexie in UI code and allows it in storage", () => {
    expect(rules("src/features/home/Home.tsx", 'import Dexie from "dexie";')).toEqual([
      "storage-boundary",
    ]);
    expect(rules("src/storage/db.ts", 'import Dexie from "dexie";')).toEqual([]);
  });
});
