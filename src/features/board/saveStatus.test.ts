import { describe, expect, it } from "vitest";
import { describeStatus } from "./saveStatus";

describe("describeStatus (UI-5)", () => {
  const saved = { readOnly: false, saveStatus: "saved", draftSince: null } as const;

  it("says Saved when everything is stored", () => {
    expect(describeStatus(saved)).toEqual(["Saved", "ok"]);
  });

  it("says Saving… while a save is under way, and Could not save after a failed one", () => {
    expect(describeStatus({ ...saved, saveStatus: "saving" })).toEqual(["Saving…", "muted"]);
    expect(describeStatus({ ...saved, saveStatus: "error" })).toEqual(["Could not save", "danger"]);
  });

  it("names the revision a draft was changed after, once it is saved", () => {
    expect(describeStatus({ ...saved, draftSince: "B" })).toEqual([
      "Draft · since Rev B",
      "attention",
    ]);
    // A failure is more pressing than the draft.
    expect(describeStatus({ ...saved, saveStatus: "error", draftSince: "B" })[0]).toBe(
      "Could not save",
    );
  });

  it("says Read-only in a second window, whatever else is true", () => {
    expect(describeStatus({ readOnly: true, saveStatus: "error", draftSince: "A" })).toEqual([
      "Read-only",
      "muted",
    ]);
  });
});
