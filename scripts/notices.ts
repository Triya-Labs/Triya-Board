/**
 * Writes THIRD-PARTY-NOTICES.md: every package npm installs as a production dependency, with
 * its licence, and the fonts and other files the app ships that come from elsewhere.
 *
 *   node scripts/notices.ts           write the file
 *
 * scripts/notices.test.ts fails when the file no longer matches the lockfile, so a new runtime
 * dependency cannot arrive without its licence being listed.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const NOTICES_FILE = "THIRD-PARTY-NOTICES.md";

interface LockEntry {
  readonly version?: string;
  readonly license?: string;
  readonly dev?: boolean;
  readonly devOptional?: boolean;
}

export interface RuntimePackage {
  readonly name: string;
  readonly version: string;
  readonly licence: string;
  readonly direct: boolean;
}

/** A licence a package states only in its licence file, read from its first line. */
function licenceFromFile(dir: URL): string | undefined {
  for (const name of ["LICENSE", "license", "LICENSE.md", "LICENSE.txt", "LICENSE-MIT"]) {
    const file = new URL(name, dir);
    if (!existsSync(file)) continue;
    const first = readFileSync(file, "utf8").trimStart().split("\n")[0] ?? "";
    if (/\bMIT\b/.test(first)) return "MIT";
  }
  return undefined;
}

function licenceOf(root: URL, path: string, entry: LockEntry): string {
  if (entry.license) return entry.license;
  const dir = new URL(`${path}/`, root);
  const manifestFile = new URL("package.json", dir);
  if (existsSync(manifestFile)) {
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as {
      licenses?: { type?: string }[];
    };
    const types = manifest.licenses?.flatMap((licence) => (licence.type ? [licence.type] : []));
    if (types && types.length > 0) return types.join(" OR ");
  }
  const fromFile = licenceFromFile(dir);
  if (fromFile) return fromFile;
  throw new Error(`No licence found for ${path}. Check it by hand before adding the package.`);
}

/** The production dependency tree, from package-lock.json, sorted by name and version. */
export function runtimePackages(root: URL): RuntimePackage[] {
  const lock = JSON.parse(readFileSync(new URL("package-lock.json", root), "utf8")) as {
    packages: Record<string, LockEntry>;
  };
  const manifest = JSON.parse(readFileSync(new URL("package.json", root), "utf8")) as {
    dependencies?: Record<string, string>;
  };
  const direct = new Set(Object.keys(manifest.dependencies ?? {}));
  const seen = new Map<string, RuntimePackage>();
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (path === "" || entry.dev || entry.devOptional || !entry.version) continue;
    const name = path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length);
    const key = `${name}@${entry.version}`;
    if (seen.has(key)) continue;
    seen.set(key, {
      name,
      version: entry.version,
      licence: licenceOf(root, path, entry),
      direct: direct.has(name) && path === `node_modules/${name}`,
    });
  }
  return [...seen.values()].sort((a, b) =>
    a.name === b.name ? (a.version < b.version ? -1 : 1) : a.name < b.name ? -1 : 1,
  );
}

const SHIPPED_FILES = `## Fonts and other files the app ships

These are copied out of the packages above into the build, so the app never fetches them.

| What | Where it comes from | Licence |
| --- | --- | --- |
| Excalifont (canvas hand-drawn font) | Excalidraw | SIL Open Font License 1.1 |
| Virgil (earlier hand-drawn font) | Excalidraw | SIL Open Font License 1.1 |
| Nunito | Excalidraw (The Nunito Project Authors) | SIL Open Font License 1.1 |
| Lilita One | Excalidraw (Juan Montoreano) | SIL Open Font License 1.1 |
| Assistant | Excalidraw (The Assistant Project Authors) | SIL Open Font License 1.1 |
| Cascadia Code | Excalidraw (Microsoft) | SIL Open Font License 1.1 |
| Comic Shanns | Excalidraw (Shannon Miwa and others) | MIT |
| Xiaolai SC (Chinese, Japanese and Korean glyphs) | Excalidraw (LXGW) | SIL Open Font License 1.1 |
| Liberation Sans 1.05 (canvas) | Excalidraw (Red Hat, Ascender) | Liberation Font License (GPL v2 with the font exception) |
| Liberation Sans 1.07 (PDF reading) | pdf.js \`standard_fonts\` | Liberation Font License, \`LICENSE_LIBERATION\` beside the fonts |
| Foxit Sans, Serif, Fixed, Symbol and Dingbats | pdf.js \`standard_fonts\` | BSD-style, \`LICENSE_FOXIT\` beside the fonts |
| Character maps (cmaps) | pdf.js, from Adobe's cmap-resources | BSD 3-Clause, \`LICENSE\` beside the maps |
| JPEG 2000, JBIG2 and colour-profile decoders (wasm) | pdf.js | Apache 2.0 (pdf.js); built from OpenJPEG (BSD 2-Clause) and qcms (MIT) |

The app's own icons and the starter library were made for this repository and are MIT, like the
rest of Triya Board.
`;

/** The whole notices file. */
export function noticesText(root: URL): string {
  const packages = runtimePackages(root);
  const count = new Map<string, number>();
  for (const pkg of packages) count.set(pkg.licence, (count.get(pkg.licence) ?? 0) + 1);
  const summary = [...count.entries()]
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
    .map(([licence, n]) => `| ${licence} | ${n} |`);
  const rows = packages.map(
    (pkg) => `| ${pkg.direct ? `**${pkg.name}**` : pkg.name} | ${pkg.version} | ${pkg.licence} |`,
  );
  return `# Third-party notices

Triya Board is MIT licensed (see [LICENSE](LICENSE)). It is built from the open-source work below.

This file is written by \`node scripts/notices.ts\` from \`package-lock.json\`; a unit test fails
when it is out of date. Do not edit it by hand.

${SHIPPED_FILES}
## Packages

Every package npm installs as a production dependency, ${packages.length} in all. Packages the app
depends on directly are in bold. Not all of them end up in the build: some are only used by a
dependency's own tooling. Each package's full licence text is in its folder in \`node_modules\`.

| Licence | Packages |
| --- | --- |
${summary.join("\n")}

| Package | Version | Licence |
| --- | --- | --- |
${rows.join("\n")}
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL("../", import.meta.url);
  writeFileSync(new URL(NOTICES_FILE, root), noticesText(root));
  console.log(`Wrote ${NOTICES_FILE}`);
}
