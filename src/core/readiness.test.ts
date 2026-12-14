import { describe, expect, it } from "vitest";
import type { ReadinessInput } from "./readiness";
import {
  EMPTY_BOARD_REASON,
  hasPrintableContent,
  outputReadiness,
  READ_ONLY_REASON,
  STORAGE_PAUSED_REASON,
} from "./readiness";
import type { SceneElement } from "./sheets";

const base: ReadinessInput = {
  hasContent: true,
  sheetCount: 1,
  storageCritical: false,
  readOnly: false,
  latestLabel: null,
  changedSinceLatest: false,
};

describe("output readiness (UI-15)", () => {
  it("turns both actions off on an empty board, with the reason and Insert PDF", () => {
    const readiness = outputReadiness({ ...base, hasContent: false, sheetCount: 0 });
    expect(readiness.state).toBe("empty");
    expect(readiness.download).toMatchObject({ enabled: false, reason: EMPTY_BOARD_REASON });
    expect(readiness.issue).toMatchObject({ enabled: false, reason: EMPTY_BOARD_REASON });
    expect(readiness.remedy).toBe("insert-pdf");
  });

  it("offers no Insert PDF on an empty board in a read-only window", () => {
    const readiness = outputReadiness({
      ...base,
      hasContent: false,
      sheetCount: 0,
      readOnly: true,
    });
    expect(readiness.remedy).toBeNull();
  });

  it("makes the draft a casual export and issuing start with a sheet on a drawn board without one", () => {
    const readiness = outputReadiness({ ...base, sheetCount: 0 });
    expect(readiness.state).toBe("no-sheet");
    expect(readiness.download).toMatchObject({
      enabled: true,
      kind: "casual",
      label: "Download draft PDF",
    });
    expect(readiness.issue).toMatchObject({ enabled: true, needsSheet: true, reason: null });
    expect(readiness.remedy).toBeNull();
  });

  it("turns both on for a board with a sheet", () => {
    const readiness = outputReadiness(base);
    expect(readiness.state).toBe("ready");
    expect(readiness.download).toMatchObject({ enabled: true, kind: "draft" });
    expect(readiness.issue).toMatchObject({ enabled: true, needsSheet: false });
  });

  it("names the issued PDF when nothing changed since the latest revision (REV-9)", () => {
    const unchanged = outputReadiness({ ...base, latestLabel: "A" });
    expect(unchanged.download).toMatchObject({ kind: "issued", label: "Download issued PDF" });
    const changed = outputReadiness({ ...base, latestLabel: "A", changedSinceLatest: true });
    expect(changed.download).toMatchObject({ kind: "draft", label: "Download draft PDF" });
  });

  it("pauses issuing at critical storage with Empty Trash, and keeps the draft download (STO-5)", () => {
    const readiness = outputReadiness({ ...base, storageCritical: true });
    expect(readiness.issue).toMatchObject({ enabled: false, reason: STORAGE_PAUSED_REASON });
    expect(readiness.download.enabled).toBe(true);
    expect(readiness.remedy).toBe("empty-trash");
    // Without a sheet too: the casual export still works.
    const noSheet = outputReadiness({ ...base, sheetCount: 0, storageCritical: true });
    expect(noSheet.download).toMatchObject({ enabled: true, kind: "casual" });
    expect(noSheet.issue.enabled).toBe(false);
  });

  it("never lets a read-only window issue", () => {
    const readiness = outputReadiness({ ...base, readOnly: true });
    expect(readiness.issue).toMatchObject({ enabled: false, reason: READ_ONLY_REASON });
    expect(readiness.download.enabled).toBe(true);
  });
});

describe("printable content", () => {
  const shape = (more: Partial<SceneElement> = {}): SceneElement => ({
    id: "a",
    type: "rectangle",
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    ...more,
  });

  it("counts shapes, and neither frames nor deleted elements", () => {
    expect(hasPrintableContent([])).toBe(false);
    expect(hasPrintableContent([shape({ type: "frame" })])).toBe(false);
    expect(hasPrintableContent([shape({ isDeleted: true })])).toBe(false);
    expect(hasPrintableContent([shape({ type: "frame" }), shape()])).toBe(true);
  });
});

describe("a sheet with nothing on it", () => {
  it("is ready: the sheet itself prints", () => {
    expect(outputReadiness({ ...base, hasContent: false }).state).toBe("ready");
  });
});
