'use strict'

// Fixed, reversible run alphabet for the bundled Russian Advent fallback.
// A literal tilde in plain text is doubled; a single tilde opens/closes a run.
// A run may end with the string itself. Other Unicode code units stay intact.
const LETTERS = 'ЁЄІЇАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщыьэюяёєіїўґ ,.!?:;—–«»()\n'
const DIGITS = "!#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_`abcdefghijklmnopqrstuvwx"

function decodeText(packed) {
  if (!packed.includes('~')) return packed
  let result = '', run = false
  for (let i = 0; i < packed.length; i++) {
    const char = packed[i]
    if (char === '~') {
      if (!run && packed[i + 1] === '~') { result += '~'; i++ }
      else run = !run
    } else if (run) {
      const digit = DIGITS.indexOf(char)
      if (digit < 0) throw new Error('Invalid packed Advent text')
      result += LETTERS[digit]
    } else result += char
  }
  return result
}

function decodeValue(value) {
  if (typeof value === 'string') return decodeText(value)
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) value[key] = decodeValue(value[key])
  }
  return value
}

function unpackCampaign(payload) {
  return decodeValue(payload)
}

module.exports = { LETTERS, DIGITS, unpackCampaign }
