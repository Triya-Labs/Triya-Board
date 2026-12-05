import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Builds the plain-Excalidraw bench page into bench/dist. See bench/main.tsx. */
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // Shares the app's public folder, so the bench serves the same Excalidraw fonts.
  publicDir: fileURLToPath(new URL("../public", import.meta.url)),
  plugins: [react()],
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
  preview: {
    port: 4174,
    strictPort: true,
  },
});
