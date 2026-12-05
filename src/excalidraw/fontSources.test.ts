import { describe, expect, it } from "vitest";
import { keepOwnOriginSources, splitSources } from "./fontSources";

const ORIGIN = "https://triya-board.openengtools.com";
const OWN = `url(${ORIGIN}/excalidraw-assets/fonts/Nunito/Nunito-Regular-abc.woff2) format('woff2')`;
const CDN =
  "url(https://esm.sh/@excalidraw/excalidraw@0.18.1/dist/prod/fonts/Nunito/Nunito-Regular-abc.woff2) format('woff2')";

describe("keepOwnOriginSources (PRV-1)", () => {
  it("drops the CDN fallback that Excalidraw appends to every font", () => {
    expect(keepOwnOriginSources(`${OWN}, ${CDN}`, ORIGIN)).toBe(OWN);
  });

  it("keeps same-origin, relative, data, blob and local sources in order", () => {
    const sources = [
      OWN,
      "url(/fonts/a.woff2)",
      'url("data:font/woff2;base64,AAAA,BBBB")',
      `url(blob:${ORIGIN}/1234)`,
      "local('Arial')",
    ];
    expect(keepOwnOriginSources(sources.join(", "), ORIGIN)).toBe(sources.join(", "));
  });

  it("drops other origins, including look-alikes and other schemes or ports", () => {
    const foreign = [
      "url(https://triya-board.openengtools.com.evil.example/a.woff2)",
      "url(http://triya-board.openengtools.com/a.woff2)",
      "url(https://triya-board.openengtools.com:8443/a.woff2)",
      "url('//cdn.example/a.woff2')",
    ];
    expect(keepOwnOriginSources([OWN, ...foreign].join(", "), ORIGIN)).toBe(OWN);
  });

  it("leaves the list unchanged when nothing of our own is in it", () => {
    expect(keepOwnOriginSources(CDN, ORIGIN)).toBe(CDN);
  });
});

describe("splitSources", () => {
  it("splits on top-level commas only", () => {
    expect(splitSources('url("a,b.woff2") format("woff2"), url(c.woff2), local("X, Y")')).toEqual([
      'url("a,b.woff2") format("woff2")',
      "url(c.woff2)",
      'local("X, Y")',
    ]);
  });
});
