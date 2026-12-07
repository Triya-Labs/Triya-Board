# Third-party notices

Triya Board is MIT licensed (see [LICENSE](LICENSE)). It is built from the open-source work below.

This file is written by `node scripts/notices.ts` from `package-lock.json`; a unit test fails
when it is out of date. Do not edit it by hand.

## Fonts and other files the app ships

These are copied out of the packages above into the build, so the app never fetches them.

| What | Where it comes from | Licence |
| --- | --- | --- |
| Excalifont (canvas hand-drawn font) | Excalidraw | SIL Open Font License 1.1 |
| Virgil (earlier hand-drawn font) | Excalidraw | SIL Open Font License 1.1 |
| Nunito | Excalidraw (The Nunito Project Authors) | SIL Open Font License 1.1 |
| Lilita One | Excalidraw (Juan Montoreano) | SIL Open Font License 1.1 |
| Assistant | Excalidraw (The Assistant Project Authors) | SIL Open Font License 1.1 |
| Cascadia Code | Excalidraw (Microsoft) | SIL Open Font License 1.1 |
| Comic Shanns | Excalidraw (Shannon Miwa and others) | MIT |
| Xiaolai SC (Chinese, Japanese and Korean glyphs) | Excalidraw (LXGW) | SIL Open Font License 1.1 |
| Liberation Sans 1.05 (canvas) | Excalidraw (Red Hat, Ascender) | Liberation Font License (GPL v2 with the font exception) |
| Liberation Sans 1.07 (PDF reading) | pdf.js `standard_fonts` | Liberation Font License, `LICENSE_LIBERATION` beside the fonts |
| Foxit Sans, Serif, Fixed, Symbol and Dingbats | pdf.js `standard_fonts` | BSD-style, `LICENSE_FOXIT` beside the fonts |
| Character maps (cmaps) | pdf.js, from Adobe's cmap-resources | BSD 3-Clause, `LICENSE` beside the maps |
| JPEG 2000, JBIG2 and colour-profile decoders (wasm) | pdf.js | Apache 2.0 (pdf.js); built from OpenJPEG (BSD 2-Clause) and qcms (MIT) |

The app's own icons and the starter library were made for this repository and are MIT, like the
rest of Triya Board.

## Packages

Every package npm installs as a production dependency, 291 in all. Packages the app
depends on directly are in bold. Not all of them end up in the build: some are only used by a
dependency's own tooling. Each package's full licence text is in its folder in `node_modules`.

| Licence | Packages |
| --- | --- |
| MIT | 226 |
| ISC | 38 |
| Apache-2.0 | 12 |
| BSD-3-Clause | 7 |
| (MIT AND Zlib) | 2 |
| Unlicense | 2 |
| (MPL-2.0 OR Apache-2.0) | 1 |
| 0BSD | 1 |
| CC0-1.0 | 1 |
| MIT OR SEE LICENSE IN FEEL-FREE.md | 1 |

| Package | Version | Licence |
| --- | --- | --- |
| @antfu/install-pkg | 2.1.0 | MIT |
| @babel/runtime | 7.29.17 | MIT |
| @braintree/sanitize-url | 6.0.2 | MIT |
| @braintree/sanitize-url | 7.1.2 | MIT |
| @chevrotain/cst-dts-gen | 11.0.3 | Apache-2.0 |
| @chevrotain/gast | 11.0.3 | Apache-2.0 |
| @chevrotain/regexp-to-ast | 11.0.3 | Apache-2.0 |
| @chevrotain/types | 11.0.3 | Apache-2.0 |
| @chevrotain/types | 11.1.2 | Apache-2.0 |
| @chevrotain/utils | 11.0.3 | Apache-2.0 |
| **@excalidraw/excalidraw** | 0.18.1 | MIT |
| @excalidraw/laser-pointer | 1.3.1 | MIT |
| @excalidraw/markdown-to-text | 0.1.2 | MIT |
| @excalidraw/mermaid-to-excalidraw | 2.2.2 | MIT |
| @excalidraw/random-username | 1.1.0 | MIT |
| @floating-ui/core | 1.8.0 | MIT |
| @floating-ui/dom | 1.8.0 | MIT |
| @floating-ui/react-dom | 2.1.9 | MIT |
| @floating-ui/utils | 0.2.12 | MIT |
| @iconify/types | 2.0.0 | MIT |
| @iconify/utils | 3.1.8 | MIT |
| @mermaid-js/parser | 0.6.3 | MIT |
| @mermaid-js/parser | 1.2.1 | MIT |
| @napi-rs/canvas | 1.2.1 | MIT |
| @napi-rs/canvas-android-arm64 | 1.2.1 | MIT |
| @napi-rs/canvas-darwin-arm64 | 1.2.1 | MIT |
| @napi-rs/canvas-darwin-x64 | 1.2.1 | MIT |
| @napi-rs/canvas-linux-arm-gnueabihf | 1.2.1 | MIT |
| @napi-rs/canvas-linux-arm64-gnu | 1.2.1 | MIT |
| @napi-rs/canvas-linux-arm64-musl | 1.2.1 | MIT |
| @napi-rs/canvas-linux-riscv64-gnu | 1.2.1 | MIT |
| @napi-rs/canvas-linux-x64-gnu | 1.2.1 | MIT |
| @napi-rs/canvas-linux-x64-musl | 1.2.1 | MIT |
| @napi-rs/canvas-win32-arm64-msvc | 1.2.1 | MIT |
| @napi-rs/canvas-win32-x64-msvc | 1.2.1 | MIT |
| @radix-ui/primitive | 1.0.0 | MIT |
| @radix-ui/primitive | 1.1.1 | MIT |
| @radix-ui/react-arrow | 1.1.2 | MIT |
| @radix-ui/react-collection | 1.0.1 | MIT |
| @radix-ui/react-compose-refs | 1.0.0 | MIT |
| @radix-ui/react-compose-refs | 1.1.1 | MIT |
| @radix-ui/react-context | 1.0.0 | MIT |
| @radix-ui/react-context | 1.1.1 | MIT |
| @radix-ui/react-direction | 1.0.0 | MIT |
| @radix-ui/react-dismissable-layer | 1.1.5 | MIT |
| @radix-ui/react-focus-guards | 1.1.1 | MIT |
| @radix-ui/react-focus-scope | 1.1.2 | MIT |
| @radix-ui/react-id | 1.0.0 | MIT |
| @radix-ui/react-id | 1.1.0 | MIT |
| @radix-ui/react-popover | 1.1.6 | MIT |
| @radix-ui/react-popper | 1.2.2 | MIT |
| @radix-ui/react-portal | 1.1.4 | MIT |
| @radix-ui/react-presence | 1.0.0 | MIT |
| @radix-ui/react-presence | 1.1.2 | MIT |
| @radix-ui/react-primitive | 1.0.1 | MIT |
| @radix-ui/react-primitive | 2.0.2 | MIT |
| @radix-ui/react-roving-focus | 1.0.2 | MIT |
| @radix-ui/react-slot | 1.0.1 | MIT |
| @radix-ui/react-slot | 1.1.2 | MIT |
| @radix-ui/react-tabs | 1.0.2 | MIT |
| @radix-ui/react-use-callback-ref | 1.0.0 | MIT |
| @radix-ui/react-use-callback-ref | 1.1.0 | MIT |
| @radix-ui/react-use-controllable-state | 1.0.0 | MIT |
| @radix-ui/react-use-controllable-state | 1.1.0 | MIT |
| @radix-ui/react-use-escape-keydown | 1.1.0 | MIT |
| @radix-ui/react-use-layout-effect | 1.0.0 | MIT |
| @radix-ui/react-use-layout-effect | 1.1.0 | MIT |
| @radix-ui/react-use-rect | 1.1.0 | MIT |
| @radix-ui/react-use-size | 1.1.0 | MIT |
| @radix-ui/rect | 1.1.0 | MIT |
| @types/d3 | 7.4.3 | MIT |
| @types/d3-array | 3.2.2 | MIT |
| @types/d3-axis | 3.0.6 | MIT |
| @types/d3-brush | 3.0.6 | MIT |
| @types/d3-chord | 3.0.6 | MIT |
| @types/d3-color | 3.1.3 | MIT |
| @types/d3-contour | 3.0.6 | MIT |
| @types/d3-delaunay | 6.0.4 | MIT |
| @types/d3-dispatch | 3.0.7 | MIT |
| @types/d3-drag | 3.0.7 | MIT |
| @types/d3-dsv | 3.0.7 | MIT |
| @types/d3-ease | 3.0.2 | MIT |
| @types/d3-fetch | 3.0.7 | MIT |
| @types/d3-force | 3.0.10 | MIT |
| @types/d3-format | 3.0.4 | MIT |
| @types/d3-geo | 3.1.1 | MIT |
| @types/d3-hierarchy | 3.1.7 | MIT |
| @types/d3-interpolate | 3.0.4 | MIT |
| @types/d3-path | 3.1.1 | MIT |
| @types/d3-polygon | 3.0.2 | MIT |
| @types/d3-quadtree | 3.0.6 | MIT |
| @types/d3-random | 3.0.4 | MIT |
| @types/d3-scale | 4.0.9 | MIT |
| @types/d3-scale-chromatic | 3.1.0 | MIT |
| @types/d3-selection | 3.0.14 | MIT |
| @types/d3-shape | 3.2.0 | MIT |
| @types/d3-time | 3.0.4 | MIT |
| @types/d3-time-format | 4.0.3 | MIT |
| @types/d3-timer | 3.0.2 | MIT |
| @types/d3-transition | 3.0.9 | MIT |
| @types/d3-zoom | 3.0.9 | MIT |
| @types/geojson | 7946.0.16 | MIT |
| @types/pako | 2.0.4 | MIT |
| @types/raf | 3.4.3 | MIT |
| @upsetjs/venn.js | 2.0.0 | MIT |
| anymatch | 3.1.3 | ISC |
| aria-hidden | 1.2.6 | MIT |
| base64-arraybuffer | 1.0.2 | MIT |
| binary-extensions | 2.3.0 | MIT |
| braces | 3.0.3 | MIT |
| brotli | 2.2.0 | MIT |
| browser-fs-access | 0.29.1 | Apache-2.0 |
| canvas-roundrect-polyfill | 0.0.1 | MIT |
| canvg | 3.0.11 | MIT |
| chevrotain | 11.0.3 | Apache-2.0 |
| chevrotain-allstar | 0.3.1 | MIT |
| chokidar | 3.6.0 | MIT |
| clsx | 1.1.1 | MIT |
| commander | 7.2.0 | MIT |
| commander | 8.3.0 | MIT |
| core-js | 3.51.0 | MIT |
| cose-base | 1.0.3 | MIT |
| cose-base | 2.2.0 | MIT |
| crc-32 | 0.3.0 | Apache-2.0 |
| cross-env | 7.0.3 | MIT |
| cross-spawn | 7.1.2 | MIT |
| css-line-break | 2.1.0 | MIT |
| cssesc | 3.0.0 | MIT |
| cytoscape | 3.35.0 | MIT |
| cytoscape-cose-bilkent | 4.1.0 | MIT |
| cytoscape-fcose | 2.2.0 | MIT |
| d3 | 7.9.2 | ISC |
| d3-array | 2.12.1 | BSD-3-Clause |
| d3-array | 3.2.5 | ISC |
| d3-axis | 3.0.1 | ISC |
| d3-brush | 3.0.1 | ISC |
| d3-chord | 3.0.2 | ISC |
| d3-color | 3.1.1 | ISC |
| d3-contour | 4.0.3 | ISC |
| d3-delaunay | 6.0.6 | ISC |
| d3-dispatch | 3.0.2 | ISC |
| d3-drag | 3.0.1 | ISC |
| d3-dsv | 3.0.2 | ISC |
| d3-ease | 3.0.2 | BSD-3-Clause |
| d3-fetch | 3.0.2 | ISC |
| d3-force | 3.0.1 | ISC |
| d3-format | 3.1.3 | ISC |
| d3-geo | 3.1.2 | ISC |
| d3-hierarchy | 3.1.3 | ISC |
| d3-interpolate | 3.0.2 | ISC |
| d3-path | 1.0.9 | BSD-3-Clause |
| d3-path | 3.1.1 | ISC |
| d3-polygon | 3.0.2 | ISC |
| d3-quadtree | 3.0.2 | ISC |
| d3-random | 3.0.2 | ISC |
| d3-sankey | 0.12.3 | BSD-3-Clause |
| d3-scale | 4.0.3 | ISC |
| d3-scale-chromatic | 3.1.1 | ISC |
| d3-selection | 3.0.1 | ISC |
| d3-shape | 1.3.7 | BSD-3-Clause |
| d3-shape | 3.2.1 | ISC |
| d3-time | 3.1.1 | ISC |
| d3-time-format | 4.1.1 | ISC |
| d3-timer | 3.0.2 | ISC |
| d3-transition | 3.0.2 | ISC |
| d3-zoom | 3.0.1 | ISC |
| dagre-d3-es | 7.0.14 | MIT |
| dayjs | 1.11.23 | MIT |
| delaunator | 5.1.0 | ISC |
| detect-node-es | 1.1.0 | MIT |
| **dexie** | 4.4.7 | Apache-2.0 |
| dfa | 2.0.0 | MIT |
| dompurify | 3.5.1 | (MPL-2.0 OR Apache-2.0) |
| es-toolkit | 1.53.2 | MIT |
| es6-promise-pool | 2.5.0 | MIT |
| fast-png | 6.4.0 | MIT |
| fastdom | 1.0.12 | MIT |
| **fflate** | 0.8.3 | MIT |
| fill-range | 7.1.1 | MIT |
| font-family-papandreou | 0.2.0-patch2 | MIT |
| **fontkit** | 3.0.0 | MIT |
| fractional-indexing | 3.2.0 | CC0-1.0 |
| fsevents | 2.3.3 | MIT |
| fuzzy | 0.1.3 | MIT |
| get-nonce | 1.0.1 | MIT |
| glob-parent | 5.1.2 | ISC |
| glur | 1.1.2 | MIT |
| hachure-fill | 0.5.2 | MIT |
| html2canvas | 1.4.1 | MIT |
| iconv-lite | 0.6.3 | MIT |
| image-blob-reduce | 3.0.1 | MIT |
| immutable | 4.3.9 | MIT |
| import-meta-resolve | 4.2.0 | MIT |
| inherits | 2.0.4 | ISC |
| internmap | 1.0.1 | ISC |
| internmap | 2.0.3 | ISC |
| iobuffer | 5.4.0 | MIT |
| is-binary-path | 2.1.0 | MIT |
| is-extglob | 2.1.1 | MIT |
| is-glob | 4.0.3 | MIT |
| is-number | 7.0.0 | MIT |
| isexe | 2.0.0 | ISC |
| jotai | 2.11.0 | MIT |
| jotai-scope | 0.7.2 | MIT |
| **jspdf** | 4.2.1 | MIT |
| katex | 0.16.47 | MIT |
| khroma | 2.1.0 | MIT |
| langium | 3.3.1 | MIT |
| layout-base | 1.0.2 | MIT |
| layout-base | 2.0.1 | MIT |
| lodash-es | 4.17.21 | MIT |
| lodash.debounce | 4.0.8 | MIT |
| lodash.throttle | 4.1.1 | MIT |
| marked | 16.4.2 | MIT |
| mermaid | 11.17.2 | MIT |
| multimath | 2.0.0 | MIT |
| nanoid | 3.3.3 | MIT |
| nanoid | 4.0.2 | MIT |
| normalize-path | 3.0.0 | MIT |
| object-assign | 4.1.1 | MIT |
| open-color | 1.9.1 | MIT |
| package-manager-detector | 1.10.0 | MIT |
| pako | 2.0.3 | (MIT AND Zlib) |
| pako | 2.2.0 | (MIT AND Zlib) |
| path-data-parser | 0.1.0 | MIT |
| path-key | 3.1.1 | MIT |
| **pdfjs-dist** | 6.5.438 | Apache-2.0 |
| perfect-freehand | 1.2.0 | MIT |
| performance-now | 2.1.0 | MIT |
| pica | 7.1.1 | MIT |
| picomatch | 2.3.2 | MIT |
| png-chunk-text | 1.0.0 | MIT |
| png-chunks-encode | 1.0.0 | MIT |
| png-chunks-extract | 1.0.0 | MIT |
| points-on-curve | 0.2.0 | MIT |
| points-on-curve | 1.0.1 | MIT |
| points-on-path | 0.2.1 | MIT |
| pwacompat | 2.0.17 | Apache-2.0 |
| raf | 3.4.1 | MIT |
| **react** | 19.3.1 | MIT |
| **react-dom** | 19.3.1 | MIT |
| react-remove-scroll | 2.7.2 | MIT |
| react-remove-scroll-bar | 2.3.8 | MIT |
| react-style-singleton | 2.2.3 | MIT |
| readdirp | 3.6.0 | MIT |
| regenerator-runtime | 0.13.11 | MIT |
| regexparam | 3.0.0 | MIT |
| restructure | 3.0.2 | MIT |
| rgbcolor | 1.0.1 | MIT OR SEE LICENSE IN FEEL-FREE.md |
| robust-predicates | 3.0.3 | Unlicense |
| roughjs | 4.6.4 | MIT |
| roughjs | 4.6.6 | MIT |
| rw | 1.3.3 | BSD-3-Clause |
| safer-buffer | 2.1.2 | MIT |
| sass | 1.51.0 | MIT |
| scheduler | 0.28.0 | MIT |
| shebang-command | 2.0.0 | MIT |
| shebang-regex | 3.0.0 | MIT |
| sliced | 1.0.1 | MIT |
| source-map-js | 1.3.0 | BSD-3-Clause |
| specificity | 0.4.1 | MIT |
| stackblur-canvas | 2.7.0 | MIT |
| strictdom | 1.0.1 | MIT |
| stylis | 4.4.0 | MIT |
| svg-pathdata | 6.0.3 | MIT |
| **svg2pdf.js** | 2.9.0 | MIT |
| svgpath | 2.7.0 | MIT |
| text-segmentation | 1.0.3 | MIT |
| tinyexec | 1.4.0 | MIT |
| to-regex-range | 5.0.1 | MIT |
| ts-dedent | 2.3.0 | MIT |
| tslib | 2.9.1 | 0BSD |
| tunnel-rat | 0.1.2 | MIT |
| unicode-properties | 2.0.2 | MIT |
| unicode-trie | 3.0.0 | MIT |
| use-callback-ref | 1.3.3 | MIT |
| use-sidecar | 1.1.3 | MIT |
| use-sync-external-store | 1.7.0 | MIT |
| utrie | 1.0.2 | MIT |
| uuid | 14.0.3 | MIT |
| vscode-jsonrpc | 8.2.0 | MIT |
| vscode-languageserver | 9.0.1 | MIT |
| vscode-languageserver-protocol | 3.17.5 | MIT |
| vscode-languageserver-textdocument | 1.0.16 | MIT |
| vscode-languageserver-types | 3.17.5 | MIT |
| vscode-uri | 3.0.8 | MIT |
| webworkify | 1.5.0 | MIT |
| which | 2.0.2 | ISC |
| **wouter** | 3.13.0 | Unlicense |
| zustand | 4.5.7 | MIT |
| **zustand** | 5.1.0 | MIT |
