import { articleBodyIslandKey } from '@/components/travel/stableContent/articleBodyIslandSource'

const EXCLUDED = 'script,style,noscript,template,iframe,button,input,textarea,select,svg,[hidden],[aria-hidden="true"],[inert],[data-private],[contenteditable="true"]'
const BLOCK = 'h1,h2,h3,h4,h5,h6,p,li,td,th,figcaption,blockquote,pre,div,section'
const HEADING = 'h2,h3,h4,h5,h6'
const MAX_TEXT = 250_000
const MAX_MATCHES = 200
const STORAGE_KEY = 'metravel.article-reading.v1'
const MAX_RECORDS = 64
const MAX_RECORD_AGE = 90 * 86400_000

export type ReadingIdentity = { owner: string; article: number; locale: string; revision: string }
type ReadingRecord = ReadingIdentity & { heading: string; at: number }
export type ReadingHeading = { key: string; element: HTMLElement; label: string }
export type ArticleMatch = { start: Text; startOffset: number; end: Text; endOffset: number; snippet: string }

export function readingOwner(ready: boolean, authenticated: boolean, id: unknown): string | null {
  if (!ready) return null
  if (!authenticated) return id == null ? 'guest' : null
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id) ? `user:${id}` : null
}

function visible(element: Element, body: HTMLElement): boolean {
  if (!body.contains(element)) return false
  for (let cursor: Element | null = element; cursor; cursor = cursor.parentElement) {
    if (cursor.matches(EXCLUDED)) return false
    if (cursor.matches('details:not([open])') && !cursor.querySelector(':scope > summary')?.contains(element)) return false
    const style = cursor.ownerDocument.defaultView?.getComputedStyle(cursor)
    if (style?.display === 'none' || style?.visibility === 'hidden' || style?.visibility === 'collapse'
        || style?.opacity === '0' || style?.contentVisibility === 'hidden'
        || (style?.clipPath && style.clipPath !== 'none') || (style?.clip && style.clip !== 'auto')) return false
  }
  return true
}

export function isVisibleArticleBody(body: HTMLElement) {
  return body.isConnected && visible(body, body)
}

function visibleTextNodes(root: HTMLElement, body: HTMLElement = root): Text[] {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  let length = 0
  let visited = 0
  for (let next = walker.nextNode(); next && length < MAX_TEXT && visited++ < 12_000; next = walker.nextNode()) {
    const node = next as Text
    if (!node.data.length) continue
    if (!node.parentElement || !visible(node.parentElement, body)) continue
    length += node.length
    if (length <= MAX_TEXT) nodes.push(node)
  }
  return nodes
}

export function visibleArticleHeadings(body: HTMLElement): ReadingHeading[] {
  return Array.from(body.querySelectorAll<HTMLElement>(HEADING)).slice(0, 128).flatMap((element, index) => {
    if (!visible(element, body)) return []
    const label = visibleTextNodes(element, body).map(node => node.data).join('').replace(/\s+/g, ' ').trim()
    return label ? [{ key: `${index}:${articleBodyIslandKey(label)}`, element, label }] : []
  })
}

function fold(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/ł/g, 'l')
}

type Character = { node: Text; start: number; end: number }
function foldedGroup(nodes: Text[]) {
  let text = ''
  const map: Character[] = []
  for (const node of nodes) {
    let offset = 0
    for (const character of node.data) {
      const converted = /\s/u.test(character) ? (text.endsWith(' ') ? '' : ' ') : fold(character)
      text += converted
      for (let i = 0; i < converted.length; i++) map.push({ node, start: offset, end: offset + character.length })
      offset += character.length
    }
  }
  return { text, map }
}

/** Literal folded matching within visible author blocks; never reads attributes or non-text DOM. */
export function findArticleMatches(body: HTMLElement, query: string): ArticleMatch[] {
  const needle = fold(query.trim()).replace(/\s+/g, ' ').slice(0, 100)
  if (!needle) return []
  const groups: { element: Element; nodes: Text[] }[] = []
  for (const node of visibleTextNodes(body)) {
    const nearest = node.parentElement?.closest(BLOCK)
    const element = nearest && body.contains(nearest) ? nearest : body
    const previous = groups[groups.length - 1]
    if (previous?.element === element) previous.nodes.push(node)
    else groups.push({ element, nodes: [node] })
  }
  const matches: ArticleMatch[] = []
  for (const { nodes } of groups) {
    const { text, map } = foldedGroup(nodes)
    for (let offset = text.indexOf(needle); offset >= 0; offset = text.indexOf(needle, offset + needle.length)) {
      const first = map[offset]
      const last = map[offset + needle.length - 1]
      if (!first || !last) continue
      // Never use Range.toString(): intermediate DOM between two visible
      // endpoints may contain hidden text. Build snippets only from indexed nodes.
      const contextStart = map[Math.max(0, offset - 28)]
      const contextEnd = map[Math.min(map.length - 1, offset + needle.length + 47)]
      const firstIndex = nodes.indexOf(contextStart.node)
      const lastIndex = nodes.indexOf(contextEnd.node)
      const snippet = nodes.slice(firstIndex, lastIndex + 1).map((node, i) =>
        node.data.slice(i === 0 ? contextStart.start : 0, i === lastIndex - firstIndex ? contextEnd.end : node.length)
      ).join('').replace(/\s+/g, ' ').trim().slice(0, 180)
      matches.push({ start: first.node, startOffset: first.start, end: last.node, endOffset: last.end, snippet })
      if (matches.length >= MAX_MATCHES) return matches
    }
  }
  return matches
}

export function articleScrollOwner(body: HTMLElement): HTMLElement | null {
  for (let node = body.parentElement; node; node = node.parentElement) {
    const style = node.ownerDocument.defaultView?.getComputedStyle(node)
    if (/(auto|scroll|overlay)/.test(style?.overflowY || '') && node.scrollHeight > node.clientHeight + 1) return node
  }
  return null
}

export function scrollReadingTarget(body: HTMLElement, target: HTMLElement | ArticleMatch): boolean {
  const owner = articleScrollOwner(body)
  let rect: DOMRect
  if ('start' in target) {
    if (!body.contains(target.start) || !body.contains(target.end)) return false
    if (!target.start.parentElement || !target.end.parentElement || !visible(target.start.parentElement, body) || !visible(target.end.parentElement, body)) return false
    const range = body.ownerDocument.createRange()
    try {
      range.setStart(target.start, target.startOffset); range.setEnd(target.end, target.endOffset)
      rect = range.getBoundingClientRect()
    } catch { return false } finally { range.detach() }
  } else {
    if (!body.contains(target) || !visible(target, body)) return false
    rect = target.getBoundingClientRect()
  }
  if (!Number.isFinite(rect.top)) return false
  // Leave room for the article controls and fixed page chrome; no hash/history mutation.
  const top = rect.top - (owner?.getBoundingClientRect().top || 0) - 128
  try {
    if (owner) {
      // RNW ScrollView installs its own scrollTo on the host element, taking
      // {x,y,animated}; a DOM {top,behavior} argument silently scrolls to zero.
      // Set the native DOM scroll position directly without changing x/history.
      const position = Math.min(Math.max(0, owner.scrollHeight - owner.clientHeight), Math.max(0, owner.scrollTop + top))
      if (!Number.isFinite(position)) return false
      owner.scrollTop = position
    } else {
      const view = body.ownerDocument.defaultView
      if (!view) return false
      view.scrollTo({ top: view.scrollY + top, behavior: 'auto' })
    }
    return true
  } catch { return false }
}

export function currentReadingHeading(body: HTMLElement, headings: ReadingHeading[]): ReadingHeading | null {
  const owner = articleScrollOwner(body)
  const top = (owner?.getBoundingClientRect().top || 0) + 128
  const bottom = owner?.getBoundingClientRect().bottom || body.ownerDocument.defaultView?.innerHeight || 0
  const article = body.getBoundingClientRect()
  if (article.top >= bottom || article.bottom <= top) return null
  let current: ReadingHeading | null = null
  for (const heading of headings) {
    if (!visible(heading.element, body)) continue
    const rect = heading.element.getBoundingClientRect()
    if (rect.top <= top && body.contains(heading.element)) current = heading
    else if (!current && rect.top < bottom && rect.bottom > top) return heading
    else if (rect.top > top) break
  }
  return current
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
function isRecord(value: unknown): value is ReadingRecord {
  if (!value || typeof value !== 'object') return false
  const row = value as ReadingRecord
  return typeof row.owner === 'string' && /^(guest|user:[a-zA-Z0-9_-]{1,80})$/.test(row.owner)
    && Number.isSafeInteger(row.article) && row.article > 0
    && typeof row.locale === 'string' && /^[a-z]{2}:(?:[a-z]{2}|und)$/.test(row.locale)
    && typeof row.revision === 'string' && /^[a-z0-9]+-[a-z0-9]+$/.test(row.revision)
    && typeof row.heading === 'string' && /^\d{1,3}:[a-z0-9]+-[a-z0-9]+$/.test(row.heading)
    && Number.isFinite(row.at)
}
function records(storage: StorageLike, now: number): ReadingRecord[] {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw || raw.length > 32_000) return []
    const data: unknown = JSON.parse(raw)
    return Array.isArray(data) ? data.filter(isRecord).filter(row => row.at <= now && now - row.at <= MAX_RECORD_AGE).slice(0, MAX_RECORDS) : []
  } catch { return [] }
}
const same = (a: ReadingIdentity, b: ReadingIdentity) => a.owner === b.owner && a.article === b.article && a.locale === b.locale && a.revision === b.revision
export function readReadingHeading(storage: StorageLike, identity: ReadingIdentity, now = Date.now()): string | null {
  return records(storage, now).find(row => same(row, identity))?.heading ?? null
}
export function saveReadingHeading(storage: StorageLike, identity: ReadingIdentity, heading: string, now = Date.now()): void {
  const next = { ...identity, heading, at: now }
  if (!isRecord(next)) return
  try {
    const prior = records(storage, now).filter(row => !same(row, identity))
    storage.setItem(STORAGE_KEY, JSON.stringify([next, ...prior].slice(0, MAX_RECORDS)))
  } catch { /* Local storage may be disallowed; do not persist elsewhere. */ }
}
