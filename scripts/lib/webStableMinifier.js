'use strict'

const minify = require('metro-minify-terser')

// Metro minifies one module at a time. Terser's per-module letter frequency
// otherwise gives identical snippets different local names in adjacent modules,
// making them more expensive to compress together in the final web chunk.
// Keep the function here in the worker, not in Metro's serializable config.
// Metro includes the minifierPath file contents in its transform cache key.
const first = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ$_'
const rest = first + '0123456789'
const stableNames = {
  get(index) {
    let name = first[index % first.length]
    for (let n = Math.floor(index / first.length); n > 0; n = Math.floor(n / rest.length)) {
      n -= 1
      name += rest[n % rest.length]
    }
    return name
  },
}

module.exports = function webStableMinifier(options) {
  const { config } = options
  const { mangle } = config
  if (mangle === false || mangle?.nth_identifier) return minify(options)
  return minify({
    ...options,
    config: { ...config, mangle: { ...mangle, nth_identifier: stableNames } },
  })
}
