const { isIP } = require('node:net');

// The backend uses Django 5.2 URLValidator(schemes=['http', 'https']).
// Keep the input spelling: WHATWG URL normalizes malformed shorthand IPv4,
// accepts single-label domains, and rejects some 5-digit ports Django accepts.
const pythonWhitespace = '\\p{White_Space}\\u001c-\\u001f';
const user = `[^${pythonWhitespace}:@/?#]+`;
const password = `[^${pythonWhitespace}:@/?#]*`;
const resource = `[^${pythonWhitespace}]*`;
const urlShape = new RegExp(
    `^https?://(?:${user}(?::${password})?@)?(\\[[0-9a-f:.]+\\]|[^:/?#@]+)(?::[0-9]{1,5})?(?:[/?#]${resource})?$`, 'iu',
);
const label = /^[a-z0-9\u00a1-\uffff](?:[a-z0-9\u00a1-\uffff-]{0,61}[a-z0-9\u00a1-\uffff])?$/iu;
const tld = /^(?:[a-z\u00a1-\uffff](?:[a-z\u00a1-\uffff-]{0,61}[a-z\u00a1-\uffff])|xn--[a-z0-9]{1,59})$/iu;

function isDjangoHttpUrl(value) {
    if (typeof value !== 'string' || [...value].length > 2048 || /[\t\r\n]/u.test(value)) return false;
    const match = urlShape.exec(value);
    if (!match) return false;
    // Python urlsplit rejects netloc characters that normalize to URL delimiters.
    const netloc = value.slice(value.indexOf('://') + 3).split(/[/?#]/u, 1)[0];
    const stripped = netloc.replace(/[:@?#]/gu, '');
    if (/[/:@?#]/u.test(stripped.normalize('NFKC'))) return false;
    // urlsplit isolates the authority at the first /, ? or #, then its host
    // after the last @. Reject any raw-regex/parsed-host disagreement: Django
    // can accept ?/# inside apparent userinfo, but the effective host then differs.
    const hostInfo = netloc.slice(netloc.lastIndexOf('@') + 1);
    const host = match[1];
    const isBracketed = host.startsWith('[');
    const authorityHost = isBracketed
        ? /^\[[0-9a-f:.]+\](?::[0-9]{1,5})?$/iu.test(hostInfo) && hostInfo.slice(0, hostInfo.indexOf(']') + 1)
        : hostInfo.split(':', 1)[0];
    if (authorityHost !== host) return false;
    if (netloc.includes('[') !== netloc.includes(']')) return false;
    // Brackets in credentials are permitted by urlsplit only when its final
    // host passes bracketed-host validation; do not broaden unbracketed hosts.
    if (netloc.includes('[') && !isBracketed) return false;
    const hostname = isBracketed ? host.slice(1, -1) : host;
    // Python urlsplit.hostname lowercases before the RFC 253-character check;
    // case mapping may expand a single Unicode codepoint (e.g. U+0130).
    if ([...hostname.toLowerCase()].length > 253) return false;
    if (isBracketed) return isIP(hostname) === 6;
    if (isIP(host) === 4 || /^localhost$/iu.test(host)) return true;
    const labels = host.replace(/\.$/u, '').split('.');
    return labels.length >= 2 && tld.test(labels.pop()) && labels.every(part => label.test(part));
}

// Python str.strip() uses Unicode whitespace plus U+001C–U+001F, unlike JS trim().
// This is a predicate only; POI text is returned unchanged.
function isPythonWhitespaceOnly(value) {
    for (const character of value) {
        const point = character.codePointAt(0);
        if ((point < 0x1c || point > 0x1f) && !/^\p{White_Space}$/u.test(character)) return false;
    }
    return true;
}

module.exports = { isDjangoHttpUrl, isPythonWhitespaceOnly };
