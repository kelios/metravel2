import { tokenizeHtml } from '@/utils/htmlTokens'

// Only allow reversible, attribute-free paragraphs and line breaks in the
// inline input. Any other markup must remain owned by the rich editor.
const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
}

function decodeText(value: string) {
  let supported = true
  const text = value.replace(/&(?:#(?:x[\da-f]+|\d+)|[a-z][a-z\d]*);/gi, (whole) => {
    const key = whole.slice(1, -1)
    if (key.startsWith('#')) {
      const hex = key[1]?.toLowerCase() === 'x'
      const point = Number.parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10)
      if (point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)) {
        return String.fromCodePoint(point)
      }
    } else if (Object.prototype.hasOwnProperty.call(entities, key)) {
      return entities[key]
    }
    supported = false
    return whole
  })
  // Ambiguous legacy entities without a semicolon must not be reserialized.
  if (/&(?:#[\da-z]+|[a-z][a-z\d]*)/i.test(value.replace(/&(?:#(?:x[\da-f]+|\d+)|[a-z][a-z\d]*);/gi, ''))) supported = false
  return { text, supported }
}

export function readMobileDescription(value: string | null | undefined) {
  const html = String(value ?? '')
  const tokens = tokenizeHtml(html)
  let rich = false
  let paragraph = false
  let plain = ''
  let outside = ''
  const paragraphs: string[] = []
  const preview: string[] = []

  for (const token of tokens) {
    if (token.kind === 'text') {
      const raw = html.slice(token.start, token.end)
      const decoded = decodeText(raw)
      if (!decoded.supported) rich = true
      preview.push(decoded.text)
      if (paragraph) plain += decoded.text
      else outside += decoded.text
    } else if (token.kind === 'start' && token.attrs.length === 0 && token.name === 'p' && !paragraph && !token.selfClosing) {
      if (outside.trim()) rich = true
      outside = ''
      paragraph = true
      plain = ''
      preview.push(' ')
    } else if (token.kind === 'end' && token.name === 'p' && paragraph) {
      paragraphs.push(plain)
      paragraph = false
      plain = ''
      preview.push(' ')
    } else if (token.kind === 'start' && token.name === 'br' && token.attrs.length === 0) {
      if (paragraph) plain += '\n'
      else outside += '\n'
      preview.push(' ')
    } else {
      rich = true
      preview.push(' ')
    }
  }

  if (paragraph || (paragraphs.length > 0 && outside.trim())) rich = true
  const text = paragraphs.length ? paragraphs.join('\n\n') : outside
  const isEmptyQuill = text === '\n' && paragraphs.length === 1
  // The plain serializer trims edges and collapses runs of blank paragraphs.
  // Route non-representable whitespace to rich mode instead of dropping it.
  if (!isEmptyQuill && text && (text !== text.trim() || /\n{3,}/.test(text)
    || paragraphs.some(value => value !== value.trim() || /\n{2,}/.test(value)))) rich = true
  return { text: rich ? preview.join('').replace(/\s+/g, ' ').trim() : isEmptyQuill ? '' : text, rich }
}
