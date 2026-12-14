/**
 * The component gallery for gate U1 (REDESIGN.md §7.2, phase 13): every kit component, the
 * icons and sample dialogs, light and dark. It is built with the bench page (`npm run
 * build:bench`, served at /dev/gallery/ on the bench port) and by `npm run gallery` in
 * development, never with the app: production has no such page (tests/e2e/ui-gallery.spec.ts
 * and scripts/check-size.ts check the app build).
 */
import "@/ui/tokens.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Gallery } from "./Gallery";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing");
createRoot(root).render(
  <StrictMode>
    <Gallery />
  </StrictMode>,
);
