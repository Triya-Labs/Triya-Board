import { describe, expect, it } from "vitest";
import { AUTHOR_MAX_LENGTH } from "./limits";
import {
  DEFAULT_STRIP_VARIANT,
  effectiveStripVariant,
  isStripVariant,
  normaliseAuthor,
  STRIP_VARIANTS,
  stripDate,
  stripVariantName,
} from "./strip";

describe("strip variants (TTL-1)", () => {
  it("are none, minimal, and minimal with the revision table", () => {
    expect(STRIP_VARIANTS.map((choice) => choice.variant)).toEqual([
      "none",
      "minimal",
      "minimal-with-revisions",
    ]);
    expect(DEFAULT_STRIP_VARIANT).toBe("minimal");
    expect(isStripVariant("minimal")).toBe(true);
    expect(isStripVariant("full")).toBe(false);
    expect(isStripVariant(null)).toBe(false);
    expect(stripVariantName("minimal-with-revisions")).toBe("With revision table");
  });

  it("a board's own choice wins over its project's default", () => {
    expect(effectiveStripVariant("none", "minimal")).toBe("none");
    expect(effectiveStripVariant("minimal-with-revisions", "none")).toBe("minimal-with-revisions");
  });

  it("a board without a choice follows its project", () => {
    expect(effectiveStripVariant(null, "none")).toBe("none");
    expect(effectiveStripVariant(undefined, "minimal-with-revisions")).toBe(
      "minimal-with-revisions",
    );
  });

  it("falls back to minimal when neither says anything usable", () => {
    expect(effectiveStripVariant(null, undefined)).toBe("minimal");
    expect(effectiveStripVariant("gone" as never, "also gone" as never)).toBe("minimal");
  });
});

describe("author name (TTL-3)", () => {
  it("is trimmed and has its white space run together", () => {
    expect(normaliseAuthor("  S.  Patil \n")).toBe("S. Patil");
  });

  it("is null when blank, which means no author on the strip", () => {
    expect(normaliseAuthor("   ")).toBeNull();
    expect(normaliseAuthor(null)).toBeNull();
    expect(normaliseAuthor(undefined)).toBeNull();
  });

  it("is cut at the limit", () => {
    expect(normaliseAuthor("x".repeat(AUTHOR_MAX_LENGTH + 20))).toHaveLength(AUTHOR_MAX_LENGTH);
  });
});

describe("stripDate", () => {
  it("writes the local date as YYYY-MM-DD", () => {
    expect(stripDate(new Date(2026, 11, 5, 23, 59))).toBe("2026-12-05");
    expect(stripDate(new Date(2027, 0, 9, 0, 0))).toBe("2027-01-09");
  });
});
