import { describe, expect, it } from "vitest";
import { LOCKDOWN_PROPS } from "./lockdown";

describe("Excalidraw lockdown props (PRV-1)", () => {
  it("turns off AI, embeds and collaboration", () => {
    expect(LOCKDOWN_PROPS.aiEnabled).toBe(false);
    expect(LOCKDOWN_PROPS.validateEmbeddable).toBe(false);
    expect(LOCKDOWN_PROPS.isCollaborating).toBe(false);
  });

  it("turns off the stock load, save and export actions", () => {
    const { canvasActions } = LOCKDOWN_PROPS.UIOptions;
    expect(canvasActions.loadScene).toBe(false);
    expect(canvasActions.saveToActiveFile).toBe(false);
    expect(canvasActions.export).toBe(false);
  });

  it("never passes a library return URL or a share-link handler", () => {
    expect(LOCKDOWN_PROPS).not.toHaveProperty("libraryReturnUrl");
    expect(JSON.stringify(LOCKDOWN_PROPS)).not.toContain("onExportToBackend");
  });
});
