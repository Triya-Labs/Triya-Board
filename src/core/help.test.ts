import { describe, expect, it } from "vitest";
import { EXCALIDRAW_DOCS_URL, HELP_PATH, HELP_SECTIONS, helpAddress } from "@/core/help";

describe("the help page's address (HELP-1)", () => {
  it("is a page of the app's own origin", () => {
    expect(HELP_PATH).toBe("/help/");
    expect(helpAddress()).toBe("/help/");
  });

  it("points at a section by its id", () => {
    expect(helpAddress("revisions")).toBe("/help/#revisions");
    expect(helpAddress("report-bugs")).toBe("/help/#report-bugs");
  });

  it("names each section once, as an id a link can use", () => {
    expect(new Set(HELP_SECTIONS).size).toBe(HELP_SECTIONS.length);
    for (const section of HELP_SECTIONS) expect(section).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it("links to Excalidraw's documentation over https only", () => {
    expect(new URL(EXCALIDRAW_DOCS_URL).protocol).toBe("https:");
  });
});
