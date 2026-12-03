import { getAttribute, tokenizeHtml } from '@/utils/htmlTokens'
import { htmlToPlainText } from '@/utils/seoText'

const ANSWER_CLASS = 'travel-article-answer'
export const ANSWER_ANCHOR_PREFIX = 'travel-answer-'
const WALK_FIELDS = ['time', 'distance', 'start', 'dog'] as const

export type TravelArticleAnswerField = typeof WALK_FIELDS[number]
export type TravelArticleChoice = { id: string; text: string }
export type TravelArticleAnswer =
  | { kind: 'walk'; facts: { field: TravelArticleAnswerField; text: string }[] }
  | { kind: 'collection'; choices: TravelArticleChoice[]; note?: string }

export function splitTravelArticleAnswer(html: string): {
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

  const wrapper = start('div', ANSWER_CLASS)
  if (!wrapper) return null

  let answer: TravelArticleAnswer
  if (start('ul')) {
    const choices: TravelArticleChoice[] = []
    for (let choiceIndex = 0; choiceIndex < 3; choiceIndex += 1) {
      if (!start('li')) return null
      const link = start('a')
      const href = link && getAttribute(link.attrs, 'href')
      const id = href?.slice(1)
      if (!id || !href?.startsWith('#') || !/^travel-answer-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return null
      const text = readText('a')
      if (!text || !end('li') || choices.some((choice) => choice.id === id)) return null
      choices.push({ id, text })
    }
    if (!end('ul')) return null
    if (start('p', `${ANSWER_CLASS}-note`)) {
      const note = readText('p')
      if (!note) return null
      answer = { kind: 'collection', choices, note }
    } else {
      answer = { kind: 'collection', choices }
    }
  } else {
    const facts = []
    for (const field of WALK_FIELDS) {
      if (!start('p', `${ANSWER_CLASS}-${field}`)) return null
      const text = readText('p')
      if (!text) return null
      facts.push({ field, text })
    }
    answer = { kind: 'walk', facts }
  }

  const wrapperEnd = end('div')
  if (!wrapperEnd || index === tokens.length) return null

  if (answer.kind === 'collection' && !answer.choices.every(({ id }) => {
    const matches = tokens.slice(index).filter(
      (token) => token.kind === 'start' && getAttribute(token.attrs, 'id') === id,
    )
    return matches.length === 1 && matches[0].kind === 'start' && ['h2', 'h3'].includes(matches[0].name)
  })) return null

  return { answer, body: html.slice(0, wrapper.start) + html.slice(wrapperEnd.end) }
}
