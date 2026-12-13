/**
 * The Content Security Policy (ARCHITECTURE §4.3, PRV-1).
 *
 * It ships twice: as an HTTP header in `public/_headers` (Cloudflare Workers) and as a
 * `<meta http-equiv>` tag injected into `index.html` at build time, so self-hosted copies get it
 * too. `config/csp.test.ts` fails when the two drift apart.
 *
 * `'unsafe-inline'` for styles is required by Excalidraw. Scripts never get it, and never get
 * `'unsafe-eval'`. `'wasm-unsafe-eval'` only allows compiling WebAssembly that is already part of
 * the bundle; Excalidraw uses it to resize pasted images and to subset fonts (DECISIONS D-015).
 * No directive names any origin other than the app's own.
 */
export const CSP_DIRECTIVES: ReadonlyArray<readonly [name: string, value: string]> = [
  ["default-src", "'self'"],
  ["script-src", "'self' 'wasm-unsafe-eval'"],
  ["connect-src", "'self'"],
  ["img-src", "'self' blob: data:"],
  ["font-src", "'self' data:"],
  ["style-src", "'self' 'unsafe-inline'"],
  ["worker-src", "'self' blob:"],
  ["frame-src", "'none'"],
  ["object-src", "'none'"],
  ["base-uri", "'self'"],
  ["form-action", "'none'"],
];

/** Directives a `<meta>` tag cannot carry. They are sent only as an HTTP header. */
export const CSP_HEADER_ONLY_DIRECTIVES: ReadonlyArray<readonly [name: string, value: string]> = [
  ["frame-ancestors", "'none'"],
];

function serialise(directives: ReadonlyArray<readonly [string, string]>): string {
  return directives.map(([name, value]) => `${name} ${value}`).join("; ");
}

/** The policy for the `<meta http-equiv="Content-Security-Policy">` tag. */
export const CSP_META = serialise(CSP_DIRECTIVES);

/** The policy for the `Content-Security-Policy` HTTP header. */
export const CSP_HEADER = serialise([...CSP_DIRECTIVES, ...CSP_HEADER_ONLY_DIRECTIVES]);
