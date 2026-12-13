import fs from 'node:fs'
import path from 'node:path'

import { HELP_MODE_RULE_RU, NO_PLACE_NOTE_RU, PAGE_MODE_RULE_RU, WHY_FITS_LABEL_RU, buildSystemPrompt, buildUserMessage, formatSourcesBlock } from '@/scripts/ai-assist/prompt'
import { VISITOR_RULE_RU, formatVisitorBlock } from '@/api/aiAssist/visitorContext'
import type { AiSource } from '@/api/aiAssist/types'

import { runCli } from './cli-test-utils'

// #3294 / #3358: the Python twin of the service prompt (sets/service_prompt.py) equals the TypeScript byte for byte.
const FIXTURE = path.resolve(process.cwd(), 'scripts/ai-train/assistant_prompt_service.json')
const LOCALES = ['ru', 'be', 'uk', 'pl', 'en']
const expected = () => ({ rules: { page: PAGE_MODE_RULE_RU, help: HELP_MODE_RULE_RU, visitor: VISITOR_RULE_RU }, why_label: WHY_FITS_LABEL_RU, no_place_note: NO_PLACE_NOTE_RU })

const py = (body: string, input: unknown) => {
  const script = ['import json, sys', "sys.path.insert(0, 'scripts/ai-train')", 'from datetime import datetime, timezone', 'from sets import service_prompt as s', 'data = json.load(sys.stdin)', body].join('\n')
  const run = runCli('python3', ['-I', '-c', script], { input: JSON.stringify(input) })
  expect(run.status).toBe(0)
  return JSON.parse(run.stdout)
}

const src = (over: Partial<AiSource>): AiSource => ({ type: 'quest', source_id: '1', title: 'Квест «Гродно»\nтест', url: 'https://metravel.by/quests/grodno/a', path: '/quests/grodno/a', snippet: 'Городской квест по городу Гродно (Беларусь). Точек: 9. Длительность: 90 мин.', score: 1, ...over })

const NOW = new Date('2026-12-06T10:00:00Z')
const CONTEXTS = [
  { own: { count: 5, countries: ['Польша', 'Беларусь', 'Литва', 'Латвия'], ids: [1] }, visited: [{ id: 1, title: 'Краков: путеводитель' }], wishlist: [{ id: 2, title: 'Tour du Mont Blanc (https://x.y) [a]' }, { id: 3, title: 'Закопане' }, { id: 4, title: 'Рига' }], planned: [{ id: 5, title: 'Минск за выходные', date: '2027-01-14' }], favorites: [{ id: 2, title: 'Tour du Mont Blanc' }, { id: 6, title: 'Вильнюс' }], trips: [{ place: 'Краков. Уже посещено: Париж', start: '2027-03-02', end: '2027-03-05' }, { place: 'Гданьск', start: '2026-01-02' }] },
  { own: { count: 0, countries: [], ids: [] }, visited: [], wishlist: [], planned: [], favorites: [], trips: [] },
  { own: { count: 2, countries: [], ids: [] }, visited: [{ id: 9, title: 'А'.repeat(90) }], wishlist: [], planned: [], favorites: [], trips: [] },
]

describe('service prompt form of the training sets (#3294, #3358)', () => {
  it('assistant_prompt_service.json equals the rule texts of prompt.ts and visitorContext.ts', () => {
    if (process.env.UPDATE_ASSISTANT_PROMPT === '1') fs.writeFileSync(FIXTURE, `${JSON.stringify(expected(), null, 2)}\n`)
    expect(JSON.parse(fs.readFileSync(FIXTURE, 'utf8'))).toEqual(expected())
  })

  it('system message with page, help and visitor rules is byte for byte buildSystemPrompt', () => {
    const flags = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({ page: !!(n & 1), help: !!(n & 2), visitor: !!(n & 4) }))
    const got = py('print(json.dumps([[s.system_prompt_service(l, **f) for f in data["flags"]] for l in data["locales"]], ensure_ascii=False))', { flags, locales: LOCALES })
    expect(got).toEqual(LOCALES.map((l) => flags.map((f) => buildSystemPrompt(l, f))))
  })

  it('user message: why line, page fragments, help card, no-place note and visitor line match buildUserMessage', () => {
    const cases = [
      { question: 'Квест до 90 минут?', sources: [src({ why: '75 мин' }), src({ type: 'travel', title: 'Статья', url: 'https://metravel.by/travels/b', snippet: 'Польша. Дней: 2. Месяц: май. ' + 'Текст '.repeat(100), why: 'месяц: май' })], noPlace: false, visitor: '' },
      { question: 'Что на странице?', sources: [src({ group: 'page', snippet: 'Польша. Дней: 3. ' + 'Фрагмент страницы. '.repeat(70) })], noPlace: false, visitor: '' },
      { question: 'Сколько стоит квест?', sources: [src({ type: 'help', title: 'Сколько стоит квест?', url: 'https://metravel.by/quests', snippet: 'Бесплатно.' })], noPlace: false, visitor: '' },
      { question: 'Мальдивы', sources: [src({})], noPlace: true, visitor: 'О посетителе: Статей на сайте: 2.' },
      { question: 'Пусто', sources: [], noPlace: false, visitor: '' },
    ]
    const got = py('print(json.dumps([s.build_user_message(c["question"], c["sources"], c["noPlace"], c["visitor"]) for c in data], ensure_ascii=False))', cases)
    expect(got).toEqual(cases.map((c) => buildUserMessage(c.question, c.sources, { noPlace: c.noPlace, visitor: c.visitor })))
    expect(formatSourcesBlock(cases[0].sources)).toContain(`${WHY_FITS_LABEL_RU}: 75 мин`)
  })

  it('visitor line equals formatVisitorBlock, including the token limit and dates', () => {
    const got = py('now = datetime(2026, 12, 6, 10, tzinfo=timezone.utc)\nprint(json.dumps([[s.format_visitor_block(c, now), s.format_visitor_block(c, now, 40)] for c in data], ensure_ascii=False))', CONTEXTS)
    expect(got).toEqual(CONTEXTS.map((c) => [formatVisitorBlock(c, NOW), formatVisitorBlock(c, NOW, 40)]))
    expect(got[0][0]).toMatch(/^О посетителе: /)
  })
})
