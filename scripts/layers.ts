/**
 * The dependency rules of ARCHITECTURE §3, as code. `scripts/lint-layers.ts` runs them over the
 * repository as part of `npm run lint`; `scripts/layers.test.ts` proves each rule fires.
 *
 * Type-only imports (`import type …`, `export type … from`) are erased at build time and never
 * load a module, so the rules about runtimes ignore them. Biome's `useImportType` rule
 * (separated style) and TypeScript's `verbatimModuleSyntax` guarantee that every import that
 * can be type-only is written as one.
 */

export interface ImportStatement {
  /** The module specifier as written, e.g. `react` or `@/core/theme` or `../ui/x`. */
  readonly specifier: string;
  /** True for `import type …` and `export type … from`. */
  readonly typeOnly: boolean;
  /** 1-based line of the statement. */
  readonly line: number;
}

export interface Violation {
  readonly file: string;
  readonly line: number;
  readonly specifier: string;
  readonly rule: string;
  readonly message: string;
}

const EXCALIDRAW = "@excalidraw/excalidraw";
const EXCALIDRAW_CSS = `${EXCALIDRAW}/index.css`;

/** Packages that `src/core` must never load: UI, storage and state libraries. */
const CORE_FORBIDDEN_PACKAGES = ["react", "react-dom", "dexie", "zustand", "wouter"];

function stripComments(source: string): string {
  // Keeps line numbers intact by preserving newlines inside block comments.
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
    .replace(
      /(^|[^:'"`\\])\/\/[^\n]*/g,
      (match, before: string) => before + " ".repeat(match.length - before.length),
    );
}

/** Finds every static import, re-export, dynamic import and require in a source file. */
export function parseImports(source: string): ImportStatement[] {
  const code = stripComments(source);
  const found: ImportStatement[] = [];
  const lineOf = (index: number) => code.slice(0, index).split("\n").length;

  const push = (match: RegExpMatchArray, keyword: string, specifier: string, typeOnly: boolean) => {
    found.push({
      specifier,
      typeOnly,
      line: lineOf((match.index ?? 0) + match[0].indexOf(keyword)),
    });
  };

  // import "x"
  for (const match of code.matchAll(/(?:^|[\n;])\s*import\s*(['"])([^'"\n]+)\1/g)) {
    if (match[2] !== undefined) push(match, "import", match[2], false);
  }

  // import a, { b as c }, * as d from "x"  /  import type { T } from "x"
  const importFrom =
    /(?:^|[\n;])\s*import\b(\s+type\b(?!\s*,|\s+from\b))?\s*([\w$*\s{},]+?)\s*\bfrom\s*(['"])([^'"\n]+)\3/g;
  for (const match of code.matchAll(importFrom)) {
    if (match[4] !== undefined) push(match, "import", match[4], match[1] !== undefined);
  }

  // export { a } from "x"  /  export * from "x"  /  export * as ns from "x"  /  export type …
  const exportFrom =
    /(?:^|[\n;])\s*export\b(\s+type\b)?\s*(?:\{[^}]*\}|\*(?:\s*as\s+[\w$]+)?)\s*from\s*(['"])([^'"\n]+)\2/g;
  for (const match of code.matchAll(exportFrom)) {
    if (match[3] !== undefined) push(match, "export", match[3], match[1] !== undefined);
  }

  // import("x") and require("x")
  const dynamicPattern = /\b(?:import|require)\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g;
  for (const match of code.matchAll(dynamicPattern)) {
    const specifier = match[2];
    if (specifier === undefined) continue;
    found.push({ specifier, typeOnly: false, line: lineOf(match.index ?? 0) });
  }

  return found.sort((a, b) => a.line - b.line);
}

function normalise(parts: string[]): string {
  const out: string[] = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

/**
 * Resolves a specifier to a repository-relative path such as `src/core/theme`, or returns null
 * for a package import. `file` is repository-relative with forward slashes.
 */
export function resolveSpecifier(file: string, specifier: string): string | null {
  if (specifier.startsWith("@/")) {
    return normalise(["src", ...specifier.slice(2).split("/")]);
  }
  if (specifier.startsWith(".")) {
    const dir = file.split("/").slice(0, -1);
    return normalise([...dir, ...specifier.split("/")]);
  }
  return null;
}

function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? specifier);
}

function featureOf(path: string): string | null {
  const match = /^src\/features\/([^/]+)/.exec(path);
  return match?.[1] ?? null;
}

/** Checks one file's imports against every rule. `file` is repository-relative. */
export function checkFile(file: string, source: string): Violation[] {
  const violations: Violation[] = [];
  const inSrc = file.startsWith("src/");
  const inCore = file.startsWith("src/core/");
  const inAdapter = file.startsWith("src/excalidraw/");
  const inStorage = file.startsWith("src/storage/");
  const inBench = file.startsWith("bench/");
  const isTest = /\.test\.tsx?$/.test(file);
  const ownFeature = featureOf(file);

  for (const { specifier, typeOnly, line } of parseImports(source)) {
    const report = (rule: string, message: string) =>
      violations.push({ file, line, specifier, rule, message });
    const pkg = packageName(specifier);
    const target = resolveSpecifier(file, specifier);

    // Rules 2 and 3: the Excalidraw boundary.
    if (pkg === EXCALIDRAW && !typeOnly) {
      if (!inAdapter && !inBench) {
        report(
          "excalidraw-boundary",
          "Only src/excalidraw may import the Excalidraw runtime. Use the adapter in @/excalidraw.",
        );
      } else if (specifier !== EXCALIDRAW && specifier !== EXCALIDRAW_CSS) {
        report(
          "excalidraw-deep-import",
          "No deep imports into Excalidraw. Use the package's public exports only.",
        );
      }
    }

    // Rule 1: src/core is pure.
    if (inCore && !typeOnly) {
      if (target === null) {
        if (CORE_FORBIDDEN_PACKAGES.includes(pkg)) {
          report("core-purity", `src/core is pure and must not import "${pkg}".`);
        }
      } else if (!target.startsWith("src/core/") && target !== "src/core") {
        report("core-purity", "src/core may only import from src/core.");
      }
    }

    // Rule 5: only the storage layer talks to Dexie.
    if (inSrc && pkg === "dexie" && !inStorage && !typeOnly) {
      report("storage-boundary", "Only src/storage may import Dexie. Use a repository.");
    }

    // Rule 4: features do not import each other's internals.
    if (target !== null) {
      const targetFeature = featureOf(target);
      if (targetFeature !== null && targetFeature !== ownFeature) {
        const entry = `src/features/${targetFeature}`;
        if (target !== entry && target !== `${entry}/index`) {
          report(
            "feature-internals",
            `Import another feature only through its entry point "@/features/${targetFeature}".`,
          );
        }
      }
    }

    // Tests ship with the code they test and follow the same rules; nothing extra for them.
    void isTest;
  }

  return violations;
}
