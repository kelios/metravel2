import { getAttribute, HTML_VOID_ELEMENTS, tokenizeHtml } from '@/utils/htmlTokens'
import { INERT_HTML_DROP_WITH_CONTENT } from '@/utils/inertHtml'

/** The enclosing article owns the page H1; authored headings start at H2. */
export const demoteRichTextPageHeadings = (html: string): string => html
  .replace(/<\s*h1(\b[^>]*)>/gi, '<h2$1>')
  .replace(/<\s*\/\s*h1\s*>/gi, '</h2>')


// #3593: an empty editor heading can duplicate the ID of the actual section.
// Remove attribute-free editor spacers and empty duplicates, never a unique anchor or authored content.
export function normalizeTravelArticleHeadings(html: string): string {
  const demoted = demoteRichTextPageHeadings(html)
  const emptyBody = /^(?:\s|&nbsp;|&#160;|&#x0*a0;|<br\s*\/?>)*$/i
  const mightHaveSpacer = /<h[2-6]\s*>(?:\s|&nbsp;|&#160;|&#x0*a0;|<br\s*\/?>)*<\/h[2-6]\s*>/i
  if (!/\bid\s*=/i.test(demoted) && !mightHaveSpacer.test(demoted)) return demoted

  type Heading = { name: string; id: string | null; start: number; body: number; plain: boolean; readable: boolean }
  const visibleIds = new Set<string>()
  const empty: { id: string | null; start: number; end: number }[] = []
  const stack: { name: string; hidden: boolean }[] = []
  let heading: Heading | null = null
  for (const token of tokenizeHtml(demoted)) {
    if (token.kind === 'start') {
      const hidesContent = stack.at(-1)?.hidden || token.attrs.some(({ name, value }) =>
        name === 'hidden' || name === 'inert' ||
        (name === 'aria-hidden' && value?.toLowerCase() === 'true') ||
        (name === 'style' && /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\b/i.test(value ?? '')),
      ) || INERT_HTML_DROP_WITH_CONTENT.has(token.name)
      if (!token.selfClosing && !HTML_VOID_ELEMENTS.has(token.name)) {
        stack.push({ name: token.name, hidden: Boolean(hidesContent) })
      }
      if (/^h[2-6]$/.test(token.name)) {
        const id = getAttribute(token.attrs, 'id') ?? null
        heading = {
          name: token.name, id, start: token.start, body: token.end,
          plain: token.attrs.length === 0 || Boolean(id && token.attrs.every(({ name }) => name === 'id')),
          readable: false,
        }
      }
    } else if (token.kind === 'text' && heading && !stack.at(-1)?.hidden) {
      heading.readable ||= Boolean(demoted.slice(token.start, token.end)
        .replace(/&nbsp;|&#160;|&#x0*a0;/gi, '').trim())
    } else if (token.kind === 'end') {
      const index = stack.findLastIndex(({ name }) => name === token.name)
      if (index >= 0) stack.length = index
      if (heading?.name !== token.name) continue
      const body = demoted.slice(heading.body, token.start)
      if (heading.plain && emptyBody.test(body)) {
        empty.push({ id: heading.id, start: heading.start, end: token.end })
      } else if (heading.id && heading.readable) {
        visibleIds.add(heading.id)
      }
      heading = null
    }
  }

  let start = 0
  let result = ''
  for (const span of empty) {
    if (span.id && !visibleIds.has(span.id)) continue
    result += demoted.slice(start, span.start)
    start = span.end
  }
  return start ? result + demoted.slice(start) : demoted
}
