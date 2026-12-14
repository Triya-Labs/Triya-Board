import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Builds the component gallery (bench/gallery, gate U1) into bench/dist/dev/gallery, next to the
 * bench page and served by the same preview server. A build of its own, so the bench page, the
 * PERF-1 baseline, stays exactly plain Excalidraw. Never deployed. `npm run gallery` serves it
 * in development.
 */
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // The app's public folder: theme.js and the Excalidraw fonts.
  publicDir: fileURLToPath(new URL("../public", import.meta.url)),
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  build: {
    target: "es2022",
    outDir: "dist",
    // The bench page is already in dist.
    emptyOutDir: false,
    assetsDir: "dev/gallery/assets",
    rollupOptions: {
      input: { gallery: fileURLToPath(new URL("dev/gallery/index.html", import.meta.url)) },
    },
  },
  server: { port: 4175 },
});
