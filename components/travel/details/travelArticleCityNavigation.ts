import { getAttribute, tokenizeHtml } from '@/utils/htmlTokens'
import { htmlToPlainText } from '@/utils/seoText'

export const CITY_NAV_TRAVEL_ID = 816
export const CITY_NAV_IDS = ['wroclaw-2026', 'katowice-2026', 'krakow-2026', 'warszawa-2026', 'gdansk-2026', 'poznan-2026', 'other-cities-2026'] as const
export type ArticleCityId = typeof CITY_NAV_IDS[number]
export type ArticleCityNavigation = { heading: string; note: string; choices: Array<{id: ArticleCityId; text: string}> }

/** A dormant, explicitly authored first block, using the existing sanitized
 * answer class (no new server allowlist). Never infer a city from prose. */
export function splitArticleCityNavigation(html: string, travelId: number | undefined): { navigation: ArticleCityNavigation; body: string } | null {
  if (travelId !== CITY_NAV_TRAVEL_ID || !html.includes('travel-article-answer')) return null
  const tokens = tokenizeHtml(html).filter(t => t.kind !== 'comment' && (t.kind !== 'text' || html.slice(t.start, t.end).trim()))
  let i = 0
  const start = (name: string) => {
    const t = tokens[i]
    if (t?.kind !== 'start' || t.name !== name || t.selfClosing) return null
    i++; return t
  }
  const end = (name: string) => {
    const t = tokens[i]
    if (t?.kind !== 'end' || t.name !== name) return null
    i++; return t
  }
  const text = (tag: string) => {
    const t = tokens[i]
    if (t?.kind !== 'text') return ''
    i++; return end(tag) ? htmlToPlainText(html.slice(t.start, t.end)) : ''
  }
  const wrapper = start('div')
  if (!wrapper || getAttribute(wrapper.attrs, 'class') !== 'travel-article-answer' || !start('p')) return null
  const heading = text('p')
  // Both labels are editorial content, not UI copy: accept the explicit
  // authored structure and exact seven city destinations, not one date/phrase.
  if (!heading || !start('p')) return null
  const note = text('p')
  if (!note || !start('ul')) return null
  const choices: ArticleCityNavigation['choices'] = []
  for (const id of CITY_NAV_IDS) {
    if (!start('li')) return null
    const a = start('a')
    if (!a || getAttribute(a.attrs, 'href') !== `#${id}`) return null
    const label = text('a')
    if (!label || !end('li')) return null
    choices.push({id, text: label})
  }
  if (!end('ul')) return null
  const wrapperEnd = end('div')
  if (!wrapperEnd || !CITY_NAV_IDS.every(id => {
    const matches = tokens.slice(i).filter(t => t.kind === 'start' && getAttribute(t.attrs, 'id') === id)
    return matches.length === 1 && matches[0].kind === 'start' && ['h2', 'h3'].includes(matches[0].name)
  })) return null
  return {navigation:{heading,note,choices},body:html.slice(0,wrapper.start)+html.slice(wrapperEnd.end)}
}
