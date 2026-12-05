import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

/** Mounts the app shell. Loaded by the entry script, src/main.ts. */
const root = document.getElementById("root");
if (!root) {
  throw new Error("Triya Board could not start: #root is missing from index.html");
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
