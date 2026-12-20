// #4403: quill-delta requires the standalone `lodash.isequal` (lodash 4's
// isEqual), while quill already bundles lodash-es/isEqual.js (#2360). On web
// metro.config.js resolves the standalone package here, so the editor chunk
// keeps one implementation. CommonJS, because quill-delta calls the required
// value directly.
module.exports = require('lodash-es/isEqual.js').default
