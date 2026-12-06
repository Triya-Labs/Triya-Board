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

/*
 * The same for pdf.js (IN-1, ARCHITECTURE §9): what it needs to draw a PDF made elsewhere,
 * served from `public/pdfjs/` instead of a CDN. Character maps for Chinese, Japanese and Korean
 * text, the fonts a PDF may name without carrying them, and the decoders for JPEG 2000 and
 * JBIG2 pictures and colour profiles. Their JavaScript fall-backs, for a browser without
 * WebAssembly, are left out: every browser the app supports has it.
 */
const pdfjsDir = new URL("node_modules/pdfjs-dist/", root);
const pdfjsTarget = new URL("public/pdfjs/", root);
const pdfjsStamp = new URL(".version", pdfjsTarget);
const pdfjsVersion = (
  JSON.parse(readFileSync(new URL("package.json", pdfjsDir), "utf8")) as { version: string }
).version;
const PDFJS_WASM = ["openjpeg.wasm", "jbig2.wasm", "qcms_bg.wasm"];
const pdfjsUpToDate = existsSync(pdfjsStamp) && readFileSync(pdfjsStamp, "utf8") === pdfjsVersion;
if (!pdfjsUpToDate) {
  rmSync(pdfjsTarget, { recursive: true, force: true });
  cpSync(new URL("cmaps/", pdfjsDir), new URL("cmaps/", pdfjsTarget), { recursive: true });
  cpSync(new URL("standard_fonts/", pdfjsDir), new URL("standard_fonts/", pdfjsTarget), {
    recursive: true,
  });
  for (const file of PDFJS_WASM) {
    cpSync(new URL(`wasm/${file}`, pdfjsDir), new URL(`wasm/${file}`, pdfjsTarget));
  }
  writeFileSync(pdfjsStamp, pdfjsVersion);
}
console.log(
  `pdf.js ${pdfjsVersion} assets in public/pdfjs${pdfjsUpToDate ? " (already up to date)" : ""}`,
);
