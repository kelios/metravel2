'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const legacy = require('html-entities')
const refs = require(path.join(path.dirname(require.resolve('html-entities')), 'named-references.js'))
const shim = require('../metro-stubs/html-entities-web')
const values = new Set(['', '<>&"\'é\u00a0', '&amp;amp;', 'abc &null;', '&notit;', '&amp=1', '&#x;'])
for (const name of Object.keys(refs.namedReferences.html5.entities)) {
  for (const suffix of ['', 'x', '=', ';', ' ', 'z;']) {
    values.add(name + suffix)
    values.add('prefix' + name + suffix + ' &amp; tail')
  }
}
for (const n of [...Array.from({ length: 0x10000 }, (_, i) => i), 0x10000, 0x10fffe, 0x10ffff, 0x110000, 1e15]) {
  for (const token of ['&#' + n, '&#x' + n.toString(16), '&#X' + n.toString(16)]) {
    // All BMP decimal/hex with explicit terminator; boundary malformed suffixes.
    values.add(token + ';')
    if (n < 300 || n >= 0xd7ff) {
      values.add(token)
      values.add(token + '=z')
      values.add(token + 'x')
    }
  }
}
let count = 0
for (const value of values) {
  for (const scope of ['body', 'attribute', 'strict']) {
    assert.equal(shim.decode(value, { level: 'html5', scope }), legacy.decode(value, { level: 'html5', scope }),
      JSON.stringify({ value, scope }))
    count++
  }
  assert.equal(shim.decode(value), legacy.decode(value), JSON.stringify({value, scope:'default'}))
  count++
  assert.equal(shim.encode(value), legacy.encode(value), JSON.stringify({value, mode:'default'}))
  count++
}
assert.throws(() => shim.decode('&amp;', { level: 'xml' }))
assert.throws(() => shim.encode('é', { mode: 'nonAscii' }))
// The same entities trie is already reached by sanitize-html's parser.
const { createRequire } = require('node:module')
const sanitizerRequire = createRequire(require.resolve('sanitize-html'))
const parserRequire = createRequire(sanitizerRequire.resolve('htmlparser2'))
assert.equal(parserRequire.resolve('entities/decode'), require.resolve('entities/decode'))

// Exercise the actual node-html-better-parser package against each implementation.
const parserPath = require.resolve('node-html-better-parser')
const Module = require('node:module')
const parserOriginal = require('node-html-better-parser')
delete require.cache[parserPath]
const load = Module._load
let parserShim
try {
  Module._load = function(request, parent, ...args) {
    if (request === 'html-entities' && parent?.filename === parserPath) return shim
    return load.call(this, request, parent, ...args)
  }
  parserShim = require('node-html-better-parser')
} finally {
  Module._load = load
  delete require.cache[parserPath]
}
function parseFixture(parser) {
  const element = parser.parse('<a x="&amp=1" y="&rang;">&notit; &lang; &#xD800;</a>').querySelector('a')
  const result = [element.text, element.getAttribute('x'), element.getAttribute('y')]
  element.setAttribute('x', '<>&"\'é')
  result.push(element.toString())
  return result
}
assert.deepEqual(parseFixture(parserShim), parseFixture(parserOriginal))

console.log('Exact html-entities production-browser consumer parity: ' + count + ' assertions')
