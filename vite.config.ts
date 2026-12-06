import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";
import { CSP_META } from "./config/csp.ts";
import packageJson from "./package.json" with { type: "json" };
import { PHONE_MAX_SHORT_SIDE_PX } from "./src/core/limits.ts";

/**
 * Adds the Content-Security-Policy meta tag to the built index.html (ARCHITECTURE §4.3). It is
 * left out of the dev server, whose hot-reload client needs an inline script.
 */
function cspMetaTag(): Plugin {
  return {
    name: "triya:csp-meta",
    apply: "build",
    transformIndexHtml() {
      return [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: CSP_META },
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

/** Matches every viewport that is not a phone: the complement of isPhoneViewport(). */
const NOT_PHONE_MEDIA = `(min-width: ${PHONE_MAX_SHORT_SIDE_PX}px) and (min-height: ${PHONE_MAX_SHORT_SIDE_PX}px)`;

/**
 * Tells the browser, in index.html itself, to start fetching the app shell and the canvas while
 * it is still parsing the page (PERF-1, DECISIONS D-016). Without these hints the two chunks
 * are only discovered once the entry script has run, one network round trip later.
 *
 * The hint for the canvas carries a media query, so a phone, which only ever shows the notice,
 * does not download it. There is deliberately no hint for the storage layer: on a first launch
 * nothing is read from storage until the canvas is up, and a hint would make its download compete
 * with the canvas for nothing. A device that has been here before asks for it from the entry
 * script (src/main.ts).
 */
function preloadStartupChunks(): Plugin {
  const SHELL = "src/app/start.tsx";
  const CANVAS = "src/excalidraw/ExcalidrawCanvas.tsx";
  return {
    name: "triya:preload-startup-chunks",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, context) {
        const chunks = Object.values(context.bundle ?? {}).filter((file) => file.type === "chunk");
        const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
        const find = (moduleId: string) => {
          const chunk = chunks.find((candidate) => candidate.facadeModuleId?.endsWith(moduleId));
          if (!chunk)
            throw new Error(`No chunk found for ${moduleId}; the preload hints are stale`);
          return chunk;
        };
        // A chunk and everything it imports statically, which the browser needs before it runs.
        const withStaticImports = (fileName: string, seen = new Set<string>()): Set<string> => {
          if (seen.has(fileName)) return seen;
          seen.add(fileName);
          for (const imported of byFile.get(fileName)?.imports ?? []) {
            withStaticImports(imported, seen);
          }
          return seen;
        };
        const entryFiles = new Set(
          chunks
            .filter((chunk) => chunk.isEntry)
            .flatMap((chunk) => [...withStaticImports(chunk.fileName)]),
        );
        const shellFiles = withStaticImports(find(SHELL).fileName);
        const canvasFiles = withStaticImports(find(CANVAS).fileName);
        const stylesOf = (files: Set<string>) =>
          [...files].flatMap((file) => [...(byFile.get(file)?.viteMetadata?.importedCss ?? [])]);

        const script = (file: string, media?: string) => ({
          tag: "link",
          attrs: {
            rel: "modulepreload",
            crossorigin: true,
            href: `/${file}`,
            ...(media ? { media } : {}),
          },
          injectTo: "head" as const,
        });
        const style = (file: string, media?: string) => ({
          tag: "link",
          attrs: {
            rel: "preload",
            as: "style",
            crossorigin: true,
            href: `/${file}`,
            ...(media ? { media } : {}),
          },
          injectTo: "head" as const,
        });

        const shellOnly = [...shellFiles].filter((file) => !entryFiles.has(file));
        const canvasOnly = [...canvasFiles].filter(
          (file) => !entryFiles.has(file) && !shellFiles.has(file),
        );
        return [
          ...shellOnly.map((file) => script(file)),
          ...stylesOf(new Set(shellOnly)).map((file) => style(file)),
          ...canvasOnly.map((file) => script(file, NOT_PHONE_MEDIA)),
          ...stylesOf(new Set(canvasOnly)).map((file) => style(file, NOT_PHONE_MEDIA)),
        ];
      },
    },
  };
}

export default defineConfig({
  // Written into every export's triya.json (DATA-FORMAT.md).
  define: { __APP_VERSION__: JSON.stringify(packageJson.version) },
  plugins: [
    react(),
    cspMetaTag(),
    preloadStartupChunks(),
    VitePWA({
      // The user decides when to reload into a new version (ARCHITECTURE §11).
      registerType: "prompt",
      // Registration happens in src/app/UpdatePrompt.tsx. No inline script: the CSP forbids it.
      injectRegister: false,
      manifest: {
        name: "Triya Board",
        short_name: "Triya Board",
        description: "Fast engineering whiteboards. Revisioned, offline, not to scale.",
        lang: "en",
        display: "standalone",
        start_url: "/",
        scope: "/",
        theme_color: "#1f2a44",
        background_color: "#ffffff",
        // The installed app's icon offers "New quick sketch" (HOME-4). The address is handled
        // by src/app/QuickSketchAction.tsx.
        shortcuts: [
          {
            name: "New quick sketch",
            short_name: "Quick sketch",
            description: "Open a blank board at once",
            url: "/?action=quick-sketch",
            icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
          },
        ],
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // Precache every build output, including lazy chunks and all Excalidraw fonts, so the
        // app is fully usable offline after the first load (PRV-2). The pdf.js files (character
        // maps, standard fonts, decoders) are there for inserting PDF pages offline (IN-1).
        globPatterns: [
          "**/*.{js,css,html,svg,png,ico,woff2,webmanifest}",
          "pdfjs/**/*.{bcmap,pfb,ttf,wasm}",
        ],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: "/index.html",
        cleanupOutdatedCaches: true,
        // Take control of the page that installed the service worker. Lazy chunks and fonts
        // asked for later in that first session then come from the precache, even offline, and
        // "Reload to update" works in the same session. A new version still waits for the user:
        // skipWaiting only happens when they press the button.
        clientsClaim: true,
      },
    }),
  ],
  resolve: {
    tsconfigPaths: true,
    // jsPDF can turn HTML and SVG into PDF with these three, which it would fetch on demand.
    // The app never asks for that, so they are left out of the build instead of being shipped
    // and precached for nothing.
    alias: Object.fromEntries(
      ["html2canvas", "dompurify", "canvg"].map((name) => [
        name,
        fileURLToPath(new URL("./src/pdf/notBundled.ts", import.meta.url)),
      ]),
    ),
  },
  build: {
    target: "es2022",
    sourcemap: false,
    // Excalidraw is one large lazy chunk by nature. The budget that matters is the initial
    // chunk, checked by scripts/check-size.ts.
    chunkSizeWarningLimit: 4000,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
  test: {
    include: [
      "src/**/*.test.{ts,tsx}",
      "config/**/*.test.ts",
      "scripts/**/*.test.ts",
      "tests/golden/**/*.test.ts",
    ],
    environment: "node",
  },
});
