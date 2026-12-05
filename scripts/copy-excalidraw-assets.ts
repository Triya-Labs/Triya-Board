/**
 * Copies Excalidraw's font files out of the installed package into `public/excalidraw-assets/`,
 * so the app serves them from its own origin (PRV-1, ARCHITECTURE §4.3). Without this the library
 * would download its fonts from esm.sh.
 *
 * Runs before `npm run dev` and `npm run build`. The copy is not committed.
 */
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const packageDir = new URL("node_modules/@excalidraw/excalidraw/", root);
const source = new URL("dist/prod/fonts/", packageDir);
const targetDir = new URL("public/excalidraw-assets/", root);
const target = new URL("fonts/", targetDir);
const stamp = new URL(".version", targetDir);

const { version } = JSON.parse(readFileSync(new URL("package.json", packageDir), "utf8")) as {
  version: string;
};

if (!existsSync(source)) {
  throw new Error(`Excalidraw fonts not found at ${fileURLToPath(source)}. Run "npm ci" first.`);
}

const upToDate = existsSync(stamp) && readFileSync(stamp, "utf8") === version && existsSync(target);
if (!upToDate) {
  rmSync(targetDir, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
  writeFileSync(stamp, version);
}

const families = readdirSync(target).length;
console.log(
  `Excalidraw ${version} fonts: ${families} families in public/excalidraw-assets/fonts${
    upToDate ? " (already up to date)" : ""
  }`,
);
