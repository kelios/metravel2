'use strict'

// Production-browser-only html-entities 2.6.0 subset for three audited callers.
// Reuse the HTML5 trie already carried by sanitize-html's parser. The matching
// regex and the two HTML4-compatible angle entities preserve legacy behavior
// of html-entities, including malformed/numeric edge cases.
/*! Matching expression derived from html-entities 2.6.0.
Copyright (c) 2021 Dulin Marat

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
const { decodeHTML, decodeHTMLStrict, replaceCodePoint } = require('entities/decode')
const BODY = /&centerdot;|&copysr;|&divideontimes;|&gtcc;|&gtcir;|&gtdot;|&gtlPar;|&gtquest;|&gtrapprox;|&gtrarr;|&gtrdot;|&gtreqless;|&gtreqqless;|&gtrless;|&gtrsim;|&ltcc;|&ltcir;|&ltdot;|&lthree;|&ltimes;|&ltlarr;|&ltquest;|&ltrPar;|&ltri;|&ltrie;|&ltrif;|&notin;|&notinE;|&notindot;|&notinva;|&notinvb;|&notinvc;|&notni;|&notniva;|&notnivb;|&notnivc;|&parallel;|&timesb;|&timesbar;|&timesd;|&(?:AElig|AMP|Aacute|Acirc|Agrave|Aring|Atilde|Auml|COPY|Ccedil|ETH|Eacute|Ecirc|Egrave|Euml|GT|Iacute|Icirc|Igrave|Iuml|LT|Ntilde|Oacute|Ocirc|Ograve|Oslash|Otilde|Ouml|QUOT|REG|THORN|Uacute|Ucirc|Ugrave|Uuml|Yacute|aacute|acirc|acute|aelig|agrave|amp|aring|atilde|auml|brvbar|ccedil|cedil|cent|copy|curren|deg|divide|eacute|ecirc|egrave|eth|euml|frac12|frac14|frac34|gt|iacute|icirc|iexcl|igrave|iquest|iuml|laquo|lt|macr|micro|middot|nbsp|not|ntilde|oacute|ocirc|ograve|ordf|ordm|oslash|otilde|ouml|para|plusmn|pound|quot|raquo|reg|sect|shy|sup1|sup2|sup3|szlig|thorn|times|uacute|ucirc|ugrave|uml|uuml|yacute|yen|yuml|#\d+|#[xX][\da-fA-F]+|[0-9a-zA-Z]+);?/g
const ATTRIBUTE = /&(?:#\d+|#[xX][\da-fA-F]+|[0-9a-zA-Z]+)[;=]?/g
const STRICT = /&(?:#\d+|#[xX][\da-fA-F]+|[0-9a-zA-Z]+);/g

function decode(text, { level = 'all', scope = 'body' } = {}) {
  if (level !== 'all' && level !== 'html5') throw new Error('Unsupported web entity level')
  const pattern = scope === 'body' ? BODY : scope === 'attribute' ? ATTRIBUTE : scope === 'strict' ? STRICT : null
  if (!pattern) throw new Error('Unsupported web entity scope')
  if (!text) return ''
  return text.replace(pattern, entity => {
    if (scope === 'attribute' && entity.endsWith('=')) return entity
    if (entity[1] === '#') {
      const code = entity[2]?.toLowerCase() === 'x' ? parseInt(entity.slice(3), 16) : parseInt(entity.slice(2), 10)
      if (code >= 0x10ffff) return '\ufffd'
      // The old package preserved lone surrogate code units, unlike HTML5.
      if (code >= 0xd800 && code <= 0xdfff) return String.fromCharCode(code)
      return String.fromCodePoint(replaceCodePoint(code))
    }
    if (entity === '&lang;') return '\u2329'
    if (entity === '&rang;') return '\u232a'
    if (entity.endsWith(';')) return decodeHTMLStrict(entity)
    // Only decode a complete legacy semicolon-optional name. In attribute
    // mode the old tokenizer consumes unknown names whole, not their prefix.
    const expected = decodeHTMLStrict(entity + ';')
    return expected !== entity + ';' && decodeHTML(entity) === expected ? expected : entity
  })
}

const SPECIAL = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }
function encode(text, { level = 'all', mode = 'specialChars', numeric = 'decimal' } = {}) {
  if ((level !== 'all' && level !== 'html5') || mode !== 'specialChars' || numeric !== 'decimal') {
    throw new Error('Unsupported web entity encoding options')
  }
  return text ? String.prototype.replace.call(text, /[<>'"&]/g, character => SPECIAL[character]) : ''
}

module.exports = { decode, encode }
