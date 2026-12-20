// #4403: @cantoo/pdf-lib (es/api/colors.js) imports only `converter` from the
// culori barrel, to turn a colour string into RGB for drawSvg. Metro does not
// tree-shake, so the barrel put every culori utility (difference, filters,
// interpolation, formatting, ~40 KB raw) into the PDF chunk. culori's own
// `bootstrap/all.js` (published as `culori/all`) registers every colour mode in
// the barrel's order, so parsing and conversion are unchanged; only the names
// pdf-lib imports are exported. metro.config.js routes only pdf-lib's own
// `culori` import here, and __tests__/scripts/web-vendor-single-copy-stubs.test.ts fails
// if pdf-lib starts to need a name this file does not export.
import 'culori/src/bootstrap/all.js'

export { default as converter } from 'culori/src/converter.js'
