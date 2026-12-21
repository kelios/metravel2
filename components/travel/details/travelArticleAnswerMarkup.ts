import { getAttribute, tokenizeHtml } from '@/utils/htmlTokens'
import { htmlToPlainText } from '@/utils/seoText'

const ANSWER_CLASS = 'travel-article-answer'
export const ANSWER_ANCHOR_PREFIX = 'travel-answer-'
export const CITY_NAV_TRAVEL_ID = 816
export const CITY_NAV_IDS = ['wroclaw-2026', 'katowice-2026', 'krakow-2026', 'warszawa-2026', 'gdansk-2026', 'poznan-2026', 'other-cities-2026'] as const

const WALK_FIELDS = ['time', 'distance', 'start', 'dog'] as const

export type TravelArticleAnswerField = typeof WALK_FIELDS[number]
export type TravelArticleChoice = { id: string; text: string }
/** A run of a facts-table cell: plain text, or a link the author put in the cell. */
export type TravelArticleAnswerSegment = { text: string; href?: string }
export type TravelArticleAnswerRow = { label: string; value: TravelArticleAnswerSegment[] }
export type TravelArticleAnswer =
  | { kind: 'city-navigation'; heading: string; note: string; choices: TravelArticleChoice[] }
  | { kind: 'walk'; facts: { field: TravelArticleAnswerField; text: string }[] }
  | { kind: 'collection'; choices: TravelArticleChoice[]; note?: string }
  | { kind: 'facts'; rows: TravelArticleAnswerRow[] }

// A short answer: two rows is the least that is still a table, a dozen fills
// the first screen on its own (#4221: the largest authored table has eight).
const FACT_ROWS_MIN = 2
const FACT_ROWS_MAX = 12
// Cells hold dates, prices and an official source to check them: a public web
// page or a phone number. Other links are shown as their words.
const FACT_LINK_RE = /^(?:https?:\/\/[^\s/?#]+\.[^\s/?#]+\S*|tel:\+?[\d()\s-]{5,})$/i
const EDGE_SPACE_START_RE = /^(?:\s|&nbsp;|&#160;)/i
const EDGE_SPACE_END_RE = /(?:\s|&nbsp;|&#160;)$/i

export function splitTravelArticleAnswer(html: string, travelId?: number): {
  answer: TravelArticleAnswer
  body: string
} | null {
  // Keep the eager detail path for ordinary articles free of another parse.
  if (!html.includes(ANSWER_CLASS)) return null

  const tokens = tokenizeHtml(html).filter((token) => (
    token.kind !== 'comment' && (token.kind !== 'text' || html.slice(token.start, token.end).trim())
  ))
  let index = 0

  const start = (name: string, className?: string) => {
    const token = tokens[index]
    if (token?.kind !== 'start' || token.name !== name || token.selfClosing) return null
    if (className && !getAttribute(token.attrs, 'class')?.split(/\s+/).includes(className)) return null
    index += 1
    return token
  }

  const end = (name: string) => {
    const token = tokens[index]
    if (token?.kind !== 'end' || token.name !== name) return null
    index += 1
    return token
  }

  const readText = (tag: string) => {
    const token = tokens[index]
    if (token?.kind !== 'text') return ''
    index += 1
    return end(tag) ? htmlToPlainText(html.slice(token.start, token.end)) : ''
  }

  // Text and links of one cell, in order. Words between links are read from
  // the source, not the filtered tokens, so the spaces of
  // «проверяйте на <a>сайте</a>.» and «<a>тел. 1</a> <a>тел. 2</a>» survive.
  const readCell = (): TravelArticleAnswerSegment[] | null => {
    const segments: TravelArticleAnswerSegment[] = []
    let textStart = tokens[index - 1].end
    const pushText = (textEnd: number) => {
      const raw = html.slice(textStart, textEnd)
      const text = htmlToPlainText(raw)
      const before = EDGE_SPACE_START_RE.test(raw) ? ' ' : ''
      const after = EDGE_SPACE_END_RE.test(raw) ? ' ' : ''
      if (text || before) segments.push({ text: text ? `${before}${text}${after}` : ' ' })
    }
    for (;;) {
      const token = tokens[index]
      if (token?.kind === 'text') {
        index += 1
        continue
      }
      if (token?.kind === 'end' && token.name === 'td') {
        pushText(token.start)
        index += 1
        break
      }
      const link = start('a')
      if (!link) return null
      pushText(link.start)
      const text = readText('a')
      if (!text) return null
      textStart = tokens[index - 1].end
      // A sanitizer may drop a scheme it does not know (tel: in the legacy
      // path): the words stay, only the shortcut goes.
      const href = getAttribute(link.attrs, 'href')?.trim()
      segments.push(href && FACT_LINK_RE.test(href) ? { text, href } : { text })
    }
    // The cell's own padding is markup, not a space between words.
    const first = segments[0]
    const last = segments[segments.length - 1]
    if (first && !first.href) first.text = first.text.trimStart()
    if (last && !last.href) last.text = last.text.trimEnd()
    const cell = segments.filter(({ text }) => text)
    return cell.some(({ text }) => text.trim()) ? cell : null
  }

  const readChoices = (ids?: readonly string[]): TravelArticleChoice[] | null => {
    const choices: TravelArticleChoice[] = []
    for (let choiceIndex = 0; choiceIndex < (ids?.length ?? 3); choiceIndex += 1) {
      if (!start('li')) return null
      const link = start('a')
      const href = link && getAttribute(link.attrs, 'href')
      const id = href?.slice(1)
      if (!id || !href?.startsWith('#') || (ids ? id !== ids[choiceIndex] : !/^travel-answer-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))) return null
      const text = readText('a')
      if (!text || !end('li') || choices.some((choice) => choice.id === id)) return null
      choices.push({ id, text })
    }
    return end('ul') ? choices : null
  }

  const wrapper = start('div', ANSWER_CLASS)
  if (!wrapper) return null

  let answer: TravelArticleAnswer
  if (start('table')) {
    const body = start('tbody')
    const rows: TravelArticleAnswerRow[] = []
    while (start('tr')) {
      if (!start('th')) return null
      const label = readText('th')
      if (!label || !start('td')) return null
      const value = readCell()
      if (!value || !end('tr')) return null
      rows.push({ label, value })
    }
    if (body && !end('tbody')) return null
    if (!end('table') || rows.length < FACT_ROWS_MIN || rows.length > FACT_ROWS_MAX) return null
    answer = { kind: 'facts', rows }
  } else if (start('ul')) {
    const choices = readChoices()
    if (!choices) return null
    if (start('p', `${ANSWER_CLASS}-note`)) {
      const note = readText('p')
      if (!note) return null
      answer = { kind: 'collection', choices, note }
    } else {
      answer = { kind: 'collection', choices }
    }
  } else {
    // #4445: the explicit article identity, exact first wrapper and all seven
    // ordered authored links identify the city block; labels remain authored.
    const savedIndex = index
    const city = () => {
      if (travelId !== CITY_NAV_TRAVEL_ID || getAttribute(wrapper.attrs, 'class') !== ANSWER_CLASS || !start('p')) return null
      const heading = readText('p')
      if (!heading || !start('p')) return null
      const note = readText('p')
      if (!note || !start('ul')) return null
      const choices = readChoices(CITY_NAV_IDS)
      return choices ? { kind: 'city-navigation' as const, heading, note, choices } : null
    }
    const navigation = city()
    if (navigation) answer = navigation
    else {
      index = savedIndex
      const facts = []
      for (const field of WALK_FIELDS) {
        if (!start('p', `${ANSWER_CLASS}-${field}`)) return null
        const text = readText('p')
        if (!text) return null
        facts.push({ field, text })
      }
      answer = { kind: 'walk', facts }
    }
  }

  const wrapperEnd = end('div')
  if (!wrapperEnd || index === tokens.length) return null

  if ((answer.kind === 'collection' || answer.kind === 'city-navigation') && !answer.choices.every(({ id }) => {
    const matches = tokens.slice(index).filter(
      (token) => token.kind === 'start' && getAttribute(token.attrs, 'id') === id,
    )
    return matches.length === 1 && matches[0].kind === 'start' && ['h2', 'h3'].includes(matches[0].name)
  })) return null

  return { answer, body: html.slice(0, wrapper.start) + html.slice(wrapperEnd.end) }
}
