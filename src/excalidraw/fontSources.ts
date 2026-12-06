/**
 * Pure helpers for the font origin guard (see fontGuard.ts). No DOM here, so they are unit-tested
 * in Node.
 */

/** Splits a CSS `src` list on top-level commas (not inside parentheses or quotes). */
export function splitSources(source: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = "";
  for (const char of source) {
    if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth = Math.max(0, depth - 1);
    } else if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim() !== "") parts.push(current.trim());
  return parts;
}

function isOwnOrigin(entry: string, origin: string): boolean {
  const match = /^url\(\s*(['"]?)(.*?)\1\s*\)/i.exec(entry);
  if (!match) {
    // local(...) and anything that is not a URL never touches the network.
    return true;
  }
  const raw = match[2] ?? "";
  if (/^(data|blob):/i.test(raw)) return true;
  try {
    return new URL(raw, `${origin}/`).origin === origin;
  } catch {
    return false;
  }
}

/**
 * Removes every `url(...)` entry that points at another origin from a CSS font `src` list.
 * `data:`, `blob:`, `local()` and same-origin entries are kept, in order. If nothing would be
 * left, the list is returned unchanged, so the browser (and the CSP) deal with it as written.
 */
export function keepOwnOriginSources(source: string, origin: string): string {
  const entries = splitSources(source);
  const kept = entries.filter((entry) => isOwnOrigin(entry, origin));
  return kept.length > 0 ? kept.join(", ") : source;
}

/** A font face made through the guard: it remembers the source it was declared with. */
export interface DeclaredFontFace {
  readonly ownSource: string | undefined;
}
