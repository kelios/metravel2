'use strict'
// Maintainers: node scripts/lib/advent-campaign-packing.js --write
// The production browser resolver rejects a stale or edited packed artifact.
// The authoritative campaign JSON and all its public answer fields are unchanged.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { LETTERS, DIGITS, unpackCampaign } = require('../../metro-stubs/advent-campaign-codec')
const SOURCE = 'data/advent/2026.json'
const PACKED = 'data/advent/2026.browser-packed.json'

function packText(text) {
  let result = '', run = false
  for (const char of text) {
    const digit = LETTERS.indexOf(char)
    if (digit >= 0) {
      if (!run) { result += '~'; run = true }
      result += DIGITS[digit]
    } else {
      if (run) { result += '~'; run = false }
      result += char === '~' ? '~~' : char
    }
  }
  return result
}

function packValue(value) {
  if (typeof value === 'string') return packText(value)
  if (Array.isArray(value)) return value.map(packValue)
  if (value !== null && typeof value === 'object') {
    // Metro emits JSON as object literals; a __proto__ key would not be an
    // ordinary own property there. The campaign schema never uses this key.
    assert.equal(Object.keys(value).includes('__proto__'), false, 'Unsupported packed Advent object key')
    return Object.fromEntries(Object.entries(value).map(([key, member]) => [key, packValue(member)]))
  }
  return value
}

function generatePackedCampaign(sourceBytes) {
  assert.equal(LETTERS.length, DIGITS.length)
  assert.equal(new Set(LETTERS).size, LETTERS.length)
  assert.equal(new Set(DIGITS).size, DIGITS.length)
  const source = JSON.parse(sourceBytes.toString('utf8'))
  const payload = packValue(source)
  const decoded = unpackCampaign(JSON.parse(JSON.stringify(payload)))
  assert.deepEqual(decoded, source)
  assert.equal(JSON.stringify(decoded), JSON.stringify(source), 'Packed Advent campaign key order changed')
  return JSON.stringify({ schema: 'advent-campaign-browser-packed-v1',
    sourceSha256: crypto.createHash('sha256').update(sourceBytes).digest('hex'), payload }) + '\n'
}

function assertPackedCampaign(root) {
  const expected = generatePackedCampaign(fs.readFileSync(path.join(root, SOURCE)))
  const actual = fs.readFileSync(path.join(root, PACKED), 'utf8')
  assert.equal(actual === expected, true, 'Stale packed Advent fallback: run node scripts/lib/advent-campaign-packing.js --write')
}

if (require.main === module) {
  const root = path.resolve(__dirname, '../..')
  if (process.argv.length !== 3 || !['--write', '--check'].includes(process.argv[2])) {
    throw new Error('Usage: node scripts/lib/advent-campaign-packing.js --write|--check')
  }
  if (process.argv[2] === '--write') fs.writeFileSync(path.join(root, PACKED), generatePackedCampaign(fs.readFileSync(path.join(root, SOURCE))))
  assertPackedCampaign(root)
  console.log('Packed Advent fallback: exact source identity verified')
}
module.exports = { generatePackedCampaign, assertPackedCampaign }
