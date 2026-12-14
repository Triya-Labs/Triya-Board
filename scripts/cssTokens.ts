/**
 * The rule behind scripts/lint-css-tokens.ts (UI-1, REDESIGN.md §5.1): look values are written
 * in src/ui/tokens.css and nowhere else. Every other stylesheet uses the tokens.
 *
 * A declaration fails when its value has
 *   - a hex colour (#fff, #6965db, #00000080),
 *   - a colour function: rgb(), rgba(), hsl(), hsla(), hwb(), lab(), lch(), oklab(), oklch(),
 *   - a named colour such as white or black (transparent and currentColor are allowed),
 *   - a font family (font-family, or the font shorthand with anything but inherit), or
 *   - a border radius in px (0, a percentage or a var() are fine).
 *
 * Selectors are never looked at, so `#root` is fine, and `var(--color-primary)` reads
 * Excalidraw's own variables, which is allowed.
 */

export interface TokenViolation {
  readonly line: number;
  readonly property: string;
  readonly value: string;
  readonly reason: string;
}

const NAMED_COLOURS = [
  "white",
  "black",
  "red",
  "green",
  "blue",
  "gray",
  "grey",
  "silver",
  "orange",
  "yellow",
  "purple",
  "pink",
  "navy",
  "teal",
];
const NAMED = new RegExp(`(^|[\\s,(])(${NAMED_COLOURS.join("|")})(?=$|[\\s,);])`, "i");
const HEX = /#[0-9a-f]{3,8}\b/i;
const COLOUR_FUNCTION = /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i;
const PX_RADIUS = /(^|[\s(,])-?\d*\.?\d+px\b/;

/** Removes comments, keeping line breaks so line numbers stay right. */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
}

export function checkCss(css: string): TokenViolation[] {
  const text = stripComments(css);
  const violations: TokenViolation[] = [];
  // A declaration: a property, a colon, and a value up to ; or }. At-rule preludes such as
  // `@media (max-width: 900px)` are not declarations: they come before a {.
  const declaration = /(^|[{;\s])(-?[a-z][a-z-]*)\s*:\s*([^;{}]*?)\s*(?=;|})/gi;
  for (const match of text.matchAll(declaration)) {
    const property = (match[2] ?? "").toLowerCase();
    // A literal inside a var() fallback counts too: outside tokens.css a value is a token.
    const value = match[3] ?? "";
    const offset = (match.index ?? 0) + (match[1] ?? "").length;
    const line = text.slice(0, offset).split("\n").length;
    for (const reason of checkValue(property, value)) {
      violations.push({ line, property, value, reason });
    }
  }
  return violations;
}

function checkValue(property: string, value: string): string[] {
  const reasons: string[] = [];
  if (HEX.test(value)) reasons.push("hex colour");
  if (COLOUR_FUNCTION.test(value)) reasons.push("colour function");
  if (NAMED.test(value) && property !== "font-family" && property !== "font") {
    reasons.push("named colour");
  }
  if (property === "font-family" && !/^(var\(|inherit$)/.test(value)) {
    reasons.push("font family");
  }
  if (property === "font" && value !== "inherit" && !/^var\(/.test(value)) {
    reasons.push("font shorthand");
  }
  if (/^border(-[a-z]+)*-radius$/.test(property) && PX_RADIUS.test(value)) {
    reasons.push("px border radius");
  }
  return reasons;
}
