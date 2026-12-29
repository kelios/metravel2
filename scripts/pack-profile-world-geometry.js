#!/usr/bin/env node

// The expanded checked-in Natural Earth JSON remains authoritative.
// This produces an exact wire representation, without rounding or reprojection.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '../components/screens/profile/worldMap')
const SOURCE = path.join(ROOT, 'worldGeometry.json')
const OUTPUT = path.join(ROOT, 'worldGeometry.compact.json')
const CANONICAL_COORD = /^-?(?:0|[1-9]\d*)(?:\.[1-9])?$/

// #4442: every delta is a zigzag varint of 5-bit digits (polyline-style) in a
// 64-character alphabet without JSON escapes (`"` and `\\`); rings are separated
// by a space. Same tenths, same order: the representation stays exact, but ships
// ~2.4 KB gzip less than comma-separated decimals.
const ALPHABET = '?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[!]^_`abcdefghijklmnopqrstuvwxyz{|}~'
assert.equal(new Set(ALPHABET).size, 64)

function encodeDelta(value) {
  let rest = value < 0 ? -value * 2 - 1 : value * 2
  let out = ''
  while (rest >= 32) {
    out += ALPHABET[32 + (rest % 32)]
    rest = Math.floor(rest / 32)
  }
  return out + ALPHABET[rest]
}

function encodePath(svg) {
  if (!svg) return ''
  assert(svg.startsWith('M'), 'Expected an absolute M for every closed subpath')
  return svg.slice(1).split('M').map(subpath => {
    assert(subpath.endsWith('Z'), 'Expected a closed subpath')
    let lastX = 0
    let lastY = 0
    return subpath.slice(0, -1).split('L').map(pair => {
      const axes = pair.split(',')
      assert.equal(axes.length, 2, 'Expected one x,y pair per path command')
      const [x, y] = axes.map(axis => {
        assert(CANONICAL_COORD.test(axis), 'Expected a canonical integer or single nonzero decimal')
        const tenths = Math.round(Number(axis) * 10)
        assert(Number.isSafeInteger(tenths) && String(tenths / 10) === axis, 'Unsupported or non-roundtripping coordinate')
        return tenths
      })
      const dx = x - lastX
      const dy = y - lastY
      assert(Math.abs(dx) < 2 ** 29 && Math.abs(dy) < 2 ** 29, 'Delta overflow')
      lastX = x
      lastY = y
      return encodeDelta(dx) + encodeDelta(dy)
    }).join('')
  }).join(' ')
}

function packGeometryJson(source) {
  const rows = JSON.parse(source)
  assert.equal(JSON.stringify(rows), source, 'Expected compact canonical geometry source')
  // Separate homogeneous columns keep the same country insertion order and
  // exact path strings while improving compression. Centroids use the same
  // lossless tenths/zigzag varint representation as paths, deltas across rows.
  const packed = { version: 2, codes: '', paths: [], centers: '', names: [] }
  let previousX = 0
  let previousY = 0
  for (const [code, { d, cx, cy, name }] of Object.entries(rows)) {
    assert(/^[A-Z]{2}$/.test(code), 'Unexpected country code')
    assert(typeof d === 'string' && Number.isFinite(cx) && Number.isFinite(cy) && typeof name === 'string', 'Unexpected geometry row')
    assert.deepEqual(Object.keys(rows[code]), ['d', 'cx', 'cy', 'name'], 'Unexpected geometry fields or order')
    const x = Math.round(cx * 10)
    const y = Math.round(cy * 10)
    assert(Number.isSafeInteger(x) && Number.isSafeInteger(y) && x / 10 === cx && y / 10 === cy, 'Unsupported or non-roundtripping centroid')
    const dx = x - previousX
    const dy = y - previousY
    assert(Math.abs(dx) < 2 ** 29 && Math.abs(dy) < 2 ** 29, 'Centroid delta overflow')
    packed.codes += code
    packed.paths.push(encodePath(d))
    packed.centers += encodeDelta(dx) + encodeDelta(dy)
    packed.names.push(name)
    previousX = x
    previousY = y
  }
  return JSON.stringify(packed)
}

if (require.main === module) {
  const [flag, ...extra] = process.argv.slice(2)
  assert(!extra.length && [undefined, '--check', '--write'].includes(flag), 'Usage: node scripts/pack-profile-world-geometry.js [--check|--write]')
  const expected = packGeometryJson(fs.readFileSync(SOURCE, 'utf8'))
  if (flag === '--write') fs.writeFileSync(OUTPUT, expected)
  else assert.equal(fs.readFileSync(OUTPUT, 'utf8') === expected, true, 'Profile world geometry does not match the source; run with --write')
}

module.exports = { ALPHABET, encodePath, packGeometryJson }
