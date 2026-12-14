import { describe, expect, it } from "vitest";
import { canonicalDraftContent } from "./draftContent";
import { sha256Hex } from "./hash";
import {
  THUMBNAIL_HEIGHT_PX,
  THUMBNAIL_MARGIN_PX,
  THUMBNAIL_MAX_ELEMENTS,
  THUMBNAIL_WIDTH_PX,
} from "./limits";
import { fitThumbnail } from "./thumbnailFit";
import {
  boardsNeedingThumbnails,
  canHaveThumbnail,
  emptyDraftHash,
  thumbnailState,
} from "./thumbnails";

const BLANK = "blank-hash";

describe("thumbnailState (UI-19)", () => {
  it("calls a board with nothing drawn blank, whatever picture there is", () => {
    expect(thumbnailState({ draftHash: BLANK }, undefined, BLANK)).toBe("blank");
    expect(thumbnailState({ draftHash: BLANK }, "old", BLANK)).toBe("blank");
  });

  it("tells a missing, a stale and a fresh picture apart by the draft hash it was made from", () => {
    expect(thumbnailState({ draftHash: "h2" }, undefined, BLANK)).toBe("missing");
    expect(thumbnailState({ draftHash: "h2" }, "h1", BLANK)).toBe("stale");
    expect(thumbnailState({ draftHash: "h2" }, "h2", BLANK)).toBe("fresh");
  });

  it("knows the hash of an empty board as storage computes it", async () => {
    expect(await emptyDraftHash()).toBe(await sha256Hex(canonicalDraftContent([])));
  });
});

describe("boardsNeedingThumbnails (Home's backfill)", () => {
  const boards = Array.from({ length: 15 }, (_, index) => ({
    id: `b${index}`,
    draftHash: `h${index}`,
  }));

  it("takes boards without a picture or with an outdated one, in the order given, up to the limit", () => {
    const pictures = new Map([
      ["b0", "h0"], // fresh
      ["b1", "old"], // stale
    ]);
    const wanted = boardsNeedingThumbnails(boards, pictures, BLANK, 10);
    expect(wanted).toEqual(["b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8", "b9", "b10"]);
  });

  it("never picks a blank board", () => {
    const wanted = boardsNeedingThumbnails(
      [
        { id: "blank", draftHash: BLANK },
        { id: "drawn", draftHash: "h" },
      ],
      new Map(),
      BLANK,
      10,
    );
    expect(wanted).toEqual(["drawn"]);
  });
});

describe("canHaveThumbnail", () => {
  it("draws boards up to the element limit and nothing past it", () => {
    expect(canHaveThumbnail(0)).toBe(false);
    expect(canHaveThumbnail(1)).toBe(true);
    expect(canHaveThumbnail(THUMBNAIL_MAX_ELEMENTS)).toBe(true);
    expect(canHaveThumbnail(THUMBNAIL_MAX_ELEMENTS + 1)).toBe(false);
  });
});

describe("fitThumbnail", () => {
  const room = {
    width: THUMBNAIL_WIDTH_PX - 2 * THUMBNAIL_MARGIN_PX,
    height: THUMBNAIL_HEIGHT_PX - 2 * THUMBNAIL_MARGIN_PX,
  };

  it("fits a wide drawing to the width and centres it", () => {
    const fit = fitThumbnail(4000, 1000);
    expect(fit.width).toBe(room.width);
    expect(fit.height).toBe(Math.round(1000 * (room.width / 4000)));
    expect(fit.x).toBe(THUMBNAIL_MARGIN_PX);
    expect(fit.y).toBe(Math.round((THUMBNAIL_HEIGHT_PX - fit.height) / 2));
  });

  it("fits a tall drawing to the height", () => {
    const fit = fitThumbnail(1000, 3000);
    expect(fit.height).toBe(room.height);
    expect(fit.y).toBe(THUMBNAIL_MARGIN_PX);
    expect(fit.x + fit.width / 2).toBeCloseTo(THUMBNAIL_WIDTH_PX / 2, 0);
  });

  it("does not enlarge a small drawing", () => {
    const fit = fitThumbnail(100, 50);
    expect(fit).toMatchObject({ scale: 1, width: 100, height: 50 });
    expect(fit.x).toBe((THUMBNAIL_WIDTH_PX - 100) / 2);
  });

  it("copes with a drawing that has no size", () => {
    const fit = fitThumbnail(0, 0);
    expect(fit.width).toBeGreaterThan(0);
    expect(fit.height).toBeGreaterThan(0);
  });
});
