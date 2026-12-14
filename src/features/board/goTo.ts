/** Quick open's shortcut as the keyboard names it: Ctrl+P, or ⌘P on a Mac (TREE-14). */
export function goToShortcut(): string {
  return /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘P" : "Ctrl+P";
}
