import type { HelpSection } from "@/core/help";
import { helpAddress } from "@/core/help";

/**
 * Opens Triya Board's help page in a new tab (HELP-1), at the top or at one of its sections.
 * A link the user follows, on the app's own origin; offline it comes from the precache.
 */
export function openHelp(section?: HelpSection): void {
  const link = document.createElement("a");
  link.href = helpAddress(section);
  link.target = "_blank";
  link.rel = "noopener";
  link.click();
}
