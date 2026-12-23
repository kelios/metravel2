import { getAttribute, HTML_VOID_ELEMENTS, tokenizeHtml } from '@/utils/htmlTokens'
import { resolveSitePath } from '@/utils/siteLinks'
import { buildTravelPath } from '@/utils/routePaths'
import { guardServerSafeHtml, resolveServerRichTextHtml } from '@/utils/serverSafeHtml'
import type { Travel } from '@/types/types'

// /travel/<id> is the editor, not another public spelling of /travels/<slug>.
// No ID-to-slug or fuzzy guessing: suppress only a provable same public path.
const canonicalRoute = (href: string): string | null => {
  const resolved = resolveSitePath(href)
  if (!resolved) return null
  const path = resolved.split(/[?#]/, 1)[0].replace(/\/$/, '')
  const slug = /^\/travels\/([^/]+)$/.exec(path)?.[1]
  if (!slug) return null
  try {
    const decoded = decodeURIComponent(slug).normalize('NFC')
    return /^[\p{L}\p{N}_-]+$/u.test(decoded) ? buildTravelPath(decoded, { encode: false }) : null
  } catch { return null }
}

const decodeHref = (value: string): string => value.replace(/&(?:amp;|#(?:x[0-9a-f]{1,6}|[0-9]{1,7});)/gi, entity => {
  if (entity.toLowerCase() === '&amp;') return '&'
  const hex = entity[2].toLowerCase() === 'x'
  const cp = Number.parseInt(entity.slice(hex ? 3 : 2, -1), hex ? 16 : 10)
  return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : entity
})

function readVisibleEditorialRoutes(html: string): Set<string> {
  const routes = new Set<string>()
  const parents: Array<{ name: string; hidden: boolean; route: string | null }> = []
  for (const token of tokenizeHtml(html)) {
    if (token.kind === 'end') {
      let match = parents.length - 1
      while (match >= 0 && parents[match].name !== token.name) match--
      if (match >= 0) parents.length = match
      continue
    }
    const parent = parents.at(-1)
    if (token.kind === 'text' && !parent?.hidden && html.slice(token.start, token.end).replace(/&nbsp;|&#160;|&#x[aA]0;/gi, '').trim()) {
      if (parent?.route) routes.add(parent.route)
      continue
    }
    if (token.kind !== 'start') continue
    // Hidden/inert and disclosure content is not a reliable visible substitute
    // for the recommendation links; retain the automatic suggestion in doubt.
    const hidden = Boolean(parent?.hidden)
      || ['template', 'details', 'svg', 'iframe', 'noscript'].includes(token.name)
      || getAttribute(token.attrs, 'hidden') !== undefined
      || getAttribute(token.attrs, 'inert') !== undefined
      || getAttribute(token.attrs, 'aria-hidden') === 'true'
      || /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(getAttribute(token.attrs, 'style') ?? '')
    const href = token.name === 'a' ? getAttribute(token.attrs, 'href') : undefined
    const route = hidden ? null : token.name === 'a' ? (href ? canonicalRoute(decodeHref(href)) : null) : parent?.route ?? null
    if (!token.selfClosing && !HTML_VOID_ELEMENTS.has(token.name)) parents.push({ name: token.name, hidden, route })
  }
  return routes
}

/** Preserve graph order/relevance, editorial markup and the server graph itself.
 * Only canonical sanitized body is proof of editorial availability. Legacy
 * text still needs the renderer's full client sanitizer; keep links if unknown.
 */
export function filterEditorialRelatedLinks<T extends { path: string }>(travel: Travel, links: readonly T[]): T[] {
  const description = resolveServerRichTextHtml(travel.rich_text?.description, travel.description)
  if (!description.serverSanitized || !description.html) return [...links]
  const seen = readVisibleEditorialRoutes(guardServerSafeHtml(description.html))
  return links.filter(link => {
    const route = canonicalRoute(link.path)
    if (!route) return true
    if (seen.has(route)) return false
    seen.add(route)
    return true
  })
}
