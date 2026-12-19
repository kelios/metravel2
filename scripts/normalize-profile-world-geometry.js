#!/usr/bin/env node

// Lossless postprocess of the checked-in Natural Earth profile SVG paths.
// Original projection/centroids/names remain authoritative; this script does
// not fetch source data, reproject, round, or act as a geometry generator.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const GEOMETRY_PATH = path.join(__dirname, '../components/screens/profile/worldMap/worldGeometry.json')
const PATH_TOKEN = /[MLZ, ]|-?\d+(?:\.\d+)?/g
const INTEGER_DECIMAL = /^(-?\d+)\.0$/
const IS_NUMBER = /^-?\d/
const NATIVE_PATH_NUMBER = /-?\d+(?:\.\d+)?/g

function normalizePath(data) {
  const tokens = data.match(PATH_TOKEN) || []
  assert.equal(tokens.join(''), data, 'Unsupported SVG path token')
  const compact = tokens.map((token) => token.replace(INTEGER_DECIMAL, '$1')).join('')
  const after = compact.match(PATH_TOKEN) || []
  assert.equal(after.join(''), compact)
  assert.equal(after.length, tokens.length)
  tokens.forEach((token, index) => {
    if (IS_NUMBER.test(token)) assert(Object.is(Number(token), Number(after[index])))
    else assert.equal(after[index], token)
  })
  // Same tokenizer as worldGeometry.ts and WorldChoroplethMap.tsx.
  const numbers = (value) => (value.match(NATIVE_PATH_NUMBER) || []).map(Number)
  assert.deepEqual(numbers(compact), numbers(data))
  return compact
}

function normalizeGeometryJson(source) {
  const model = JSON.parse(source)
  // Refuse to reformat an independently formatted source.
  assert.equal(JSON.stringify(model), source, 'Expected compact canonical geometry JSON')
  return JSON.stringify(Object.fromEntries(Object.entries(model).map(([code, row]) => [
    code, { ...row, d: normalizePath(row.d) },
  ])))
}

if (require.main === module) {
  const [flag, ...extra] = process.argv.slice(2)
  assert(!extra.length && [undefined, '--check', '--write'].includes(flag), 'Usage: node scripts/normalize-profile-world-geometry.js [--check|--write]')
  const source = fs.readFileSync(GEOMETRY_PATH, 'utf8')
  const result = normalizeGeometryJson(source)
  if (flag === '--write') {
    if (result !== source) fs.writeFileSync(GEOMETRY_PATH, result)
  } else {
    assert.equal(result === source, true, 'Profile world geometry can be normalized; run again with --write')
  }
}

module.exports = { normalizeGeometryJson }
