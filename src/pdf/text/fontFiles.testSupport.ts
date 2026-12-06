import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { FontFaceSource } from "../types";

/**
 * The font files the canvas draws text with, for tests: read from the Excalidraw package, where
 * the app's build copies them from as well.
 */
const ROOT = fileURLToPath(
  new URL("../../../node_modules/@excalidraw/excalidraw/dist/prod/fonts/", import.meta.url),
);

/** The folders of the families the canvas offers for text, by the name the canvas uses. */
export const TEXT_FAMILIES: Readonly<Record<string, string>> = {
  Excalifont: "Excalifont",
  Nunito: "Nunito",
  Cascadia: "Cascadia",
  Virgil: "Virgil",
  "Liberation Sans": "Liberation",
  "Lilita One": "Lilita",
  "Comic Shanns": "ComicShanns",
  Xiaolai: "Xiaolai",
};

export interface FontFile {
  readonly family: string;
  readonly name: string;
  readonly url: string;
  read(): Uint8Array;
}

/** Every font file of a family, in the order of their names. */
export function fontFiles(family: string): FontFile[] {
  const folder = TEXT_FAMILIES[family];
  if (!folder) throw new Error(`No such font family: ${family}`);
  return readdirSync(`${ROOT}${folder}`)
    .filter((name) => name.endsWith(".woff2"))
    .sort()
    .map((name) => ({
      family,
      name,
      url: `https://app.test/fonts/${folder}/${name}`,
      read: () => new Uint8Array(readFileSync(`${ROOT}${folder}/${name}`)),
    }));
}

/** Reads a font file by the address `fontFiles` gave it. */
export function readFontFile(url: string): Uint8Array {
  const match = /\/fonts\/([^/]+)\/([^/]+)$/.exec(url);
  if (!match) throw new Error(`Not a font file of the tests: ${url}`);
  return new Uint8Array(readFileSync(`${ROOT}${match[1]}/${match[2]}`));
}

/** Font faces as the canvas declares them. Without a range: every file is tried for a character. */
export function faceSources(families: readonly string[]): FontFaceSource[] {
  return families.flatMap((family) =>
    fontFiles(family).map((file) => ({ family, url: file.url, unicodeRange: "" })),
  );
}
