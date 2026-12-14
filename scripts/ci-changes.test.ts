import { describe, expect, it } from "vitest";
import { codeTexts, isDocumentation, isReadByCode, needsFor } from "./ci-changes.ts";

const root = new URL("../", import.meta.url);

describe("which CI work a change needs (D-045)", () => {
  const code = ['readFileSync(new URL("../../docs/DATA-FORMAT.md", import.meta.url))'];

  it("skips everything for a change to documentation only", () => {
    expect(
      needsFor(["docs/STATUS.md", "README.md", ".github/pull_request_template.md"], code),
    ).toEqual({ verify: false, e2e: false });
  });

  it("runs the unit tests when a document that code reads changes", () => {
    expect(needsFor(["docs/STATUS.md", "docs/DATA-FORMAT.md"], code)).toEqual({
      verify: true,
      e2e: false,
    });
  });

  it("runs everything when any code, configuration or workflow changes", () => {
    for (const path of [
      "src/app/App.tsx",
      "package-lock.json",
      ".github/workflows/ci.yml",
      "scripts/ci-changes.ts",
      "tests/golden/README.md",
      "public/_headers",
      "wrangler.jsonc",
      ".nvmrc",
    ]) {
      expect(needsFor(["docs/STATUS.md", path], code), path).toEqual({ verify: true, e2e: true });
    }
  });

  it("runs everything when the list is empty", () => {
    expect(needsFor([], code)).toEqual({ verify: true, e2e: true });
    expect(needsFor(["", "  "], code)).toEqual({ verify: true, e2e: true });
  });

  it("treats Markdown in the code folders as code", () => {
    expect(isDocumentation("docs/TESTING.md")).toBe(true);
    expect(isDocumentation(".github/ISSUE_TEMPLATE/milestone-gate.md")).toBe(true);
    expect(isDocumentation("LICENSE")).toBe(true);
    expect(isDocumentation("src/features/README.md")).toBe(false);
    expect(isDocumentation("docs/diagram.png")).toBe(false);
  });

  it("matches a file named in a string, not one mentioned in a comment", () => {
    expect(isReadByCode("docs/DATA-FORMAT.md", code)).toBe(true);
    expect(isReadByCode("docs/TESTING.md", ["// see docs/TESTING.md for the limits"])).toBe(false);
    expect(isReadByCode("THIRD-PARTY-NOTICES.md", ['const F = "THIRD-PARTY-NOTICES.md";'])).toBe(
      true,
    );
  });

  it("finds the documents this repository's code reads", () => {
    const texts = codeTexts(root);
    expect(isReadByCode("docs/DATA-FORMAT.md", texts)).toBe(true);
    expect(isReadByCode("THIRD-PARTY-NOTICES.md", texts)).toBe(true);
    expect(isReadByCode("docs/STATUS.md", texts)).toBe(false);
  });
});
