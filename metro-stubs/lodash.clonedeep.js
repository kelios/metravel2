// #4403: quill-delta requires the standalone `lodash.clonedeep` (lodash 4's
// cloneDeep), while quill already bundles lodash-es/cloneDeep.js (#2360). On web
// metro.config.js resolves the standalone package here, so the editor chunk
// keeps one implementation. CommonJS, because quill-delta calls the required
// value directly.
module.exports = require('lodash-es/cloneDeep.js').default
