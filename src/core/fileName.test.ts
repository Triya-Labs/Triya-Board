import { describe, expect, it } from "vitest";
import { documentName, pdfFileName, safeFileName } from "./fileName";
import { NAME_MAX_LENGTH } from "./limits";

describe("the name of a document (OUT-3)", () => {
  it("is number, revision and title", () => {
    expect(documentName({ number: "SK-001", revision: "B", title: "Inlet manifold" })).toBe(
      "SK-001 Rev B Inlet manifold",
    );
  });

  it("leaves a blank number out", () => {
    expect(documentName({ number: null, revision: "A", title: "Inlet manifold" })).toBe(
      "Rev A Inlet manifold",
    );
    expect(documentName({ number: "  ", revision: "A", title: "Inlet manifold" })).toBe(
      "Rev A Inlet manifold",
    );
  });

  it("leaves the revision out for a board that was never issued", () => {
    expect(documentName({ number: "SK-001", revision: null, title: "Inlet manifold" })).toBe(
      "SK-001 Inlet manifold",
    );
    expect(documentName({ number: null, revision: null, title: "Inlet manifold" })).toBe(
      "Inlet manifold",
    );
  });
});

describe("the file name of a PDF (OUT-3)", () => {
  it("is the document's name with .pdf", () => {
    expect(pdfFileName({ number: "SK-001", revision: "B", title: "Inlet manifold" })).toBe(
      "SK-001 Rev B Inlet manifold.pdf",
    );
    expect(pdfFileName({ number: null, revision: "0", title: "Pump room" })).toBe(
      "Rev 0 Pump room.pdf",
    );
  });

  it("says DRAFT for unissued changes", () => {
    expect(
      pdfFileName({ number: "SK-001", revision: "B", title: "Inlet manifold" }, { draft: true }),
    ).toBe("SK-001 Rev B Inlet manifold DRAFT.pdf");
    expect(pdfFileName({ number: null, revision: null, title: "Pump room" }, { draft: true })).toBe(
      "Pump room DRAFT.pdf",
    );
  });

  it("replaces the characters Windows does not allow", () => {
    expect(
      pdfFileName({ number: "SK/001", revision: "A", title: 'Inlet: "main" <DN 150> | A*B?\\C' }),
    ).toBe("SK-001 Rev A Inlet- -main- -DN 150- - A-B--C.pdf");
    expect(pdfFileName({ number: null, revision: null, title: "Line\tbreak\nhere\u0001" })).toBe(
      "Line-break-here-.pdf",
    );
  });

  it("drops leading and trailing dots and spaces", () => {
    expect(pdfFileName({ number: null, revision: null, title: " ..notes.. " })).toBe("notes.pdf");
  });

  it("cuts a very long title and keeps the number, the revision and the extension", () => {
    const title = "Inlet manifold ".repeat(20);
    const name = pdfFileName({ number: "SK-001", revision: "B", title });
    expect(name.length).toBeLessThanOrEqual(NAME_MAX_LENGTH);
    expect(name.startsWith("SK-001 Rev B Inlet manifold Inlet")).toBe(true);
    expect(name.endsWith(".pdf")).toBe(true);
    expect(name.endsWith(" .pdf")).toBe(false);

    const draft = pdfFileName({ number: "SK-001", revision: "B", title }, { draft: true });
    expect(draft.length).toBeLessThanOrEqual(NAME_MAX_LENGTH);
    expect(draft.endsWith(" DRAFT.pdf")).toBe(true);
  });

  it("never comes out empty or as a name Windows reserves", () => {
    expect(pdfFileName({ number: null, revision: null, title: "???" })).toBe("---.pdf");
    expect(safeFileName(" . ")).toBe("Untitled");
    expect(safeFileName("CON")).toBe("CON_");
    expect(safeFileName("lpt1")).toBe("lpt1_");
    expect(safeFileName("nul.txt")).toBe("nul.txt_");
    expect(safeFileName("Console")).toBe("Console");
  });
});
