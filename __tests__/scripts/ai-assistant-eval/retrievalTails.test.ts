/**
 * Контур оценки: подбор без лексической половины и вид маршрута квеста по тегам (#5281, пункты 7 и 8).
 *
 * П.7: лексический запрос службы к бэкенду срывался по таймауту 4–34 раза за прогон набора, и подбор одной версии
 * различался между прогонами. Таймаут — бюджет задержки прода и остаётся прежним; контур теперь видит такие ходы
 * (`degraded` события `sources`) и пишет их число в отчёт. П.8: оценщик узнавал вид маршрута квеста только по
 * названию — велоквест с тегом `bike` без слова «вело» считался городским.
 */
import { createAskClient } from '@/api/aiAssist/askProvider'

import { createAskSession, parseDegraded, toCards } from '../../../scripts/ai-assistant-eval/ask-path.mjs'
import { findSubstitutedCards } from '../../../scripts/ai-assistant-eval/checks.mjs'
import { renderReport, summarize } from '../../../scripts/ai-assistant-eval/report.mjs'

const source = { type: 'quest', source_id: '2', title: 'Квест по Бресту', url: 'https://metravel.by/quests/2', path: '/quests/2', snippet: 'Городской квест по городу Брест (Беларусь)', score: 1 }
const body = (degraded: boolean | undefined) =>
  [
    `event: sources\ndata: ${JSON.stringify({ sources: [source], ...(degraded === undefined ? {} : { degraded }), remaining: 19 })}`,
    `event: text\ndata: ${JSON.stringify({ text: 'Загляните в [Квест по Бресту](https://metravel.by/quests/2)' })}`,
    `event: trace\ndata: ${JSON.stringify({ prompt_sources: [source], raw_text: 'Загляните в [Квест по Бресту](https://metravel.by/quests/2)', model_called: true })}`,
    'event: done\ndata: {"status":"done"}',
    '',
  ].join('\n\n')

describe('подбор без лексической половины виден контуру оценки (#5281, п.7)', () => {
  it('признак читается из события sources тела SSE', () => {
    expect(parseDegraded(body(true))).toBe(true)
    expect(parseDegraded(body(false))).toBe(false)
    expect(parseDegraded(body(undefined))).toBe(false)
    expect(parseDegraded('event: done\ndata: {"status":"off_topic"}\n\n')).toBe(false)
    expect(parseDegraded('event: sources\ndata: {не json\n\n')).toBe(false)
  })

  it('ход несёт `retrievalDegraded` только когда служба ответила без лексики; следующий ход диалога признак не наследует', async () => {
    const bodies = [body(true), body(false)]
    const ask = createAskSession({
      createAskClient,
      askUrl: 'http://service.test',
      visitor: '2001:db8::b',
      locale: 'ru',
      fetchImpl: async () => ({ ok: true, status: 200, headers: { get: () => 'text/event-stream' }, text: async () => bodies.shift() }),
    })
    const first = await ask('Какие квесты есть в Бресте?')
    expect(first).toMatchObject({ status: 'done', retrievalDegraded: true })
    const second = await ask('А детские?')
    expect(second.status).toBe('done')
    expect(second.retrievalDegraded).toBeUndefined()
  })

  const turn = (degraded: boolean) => ({
    question: 'Какие квесты есть в Бресте?',
    expect: 'answer',
    observed: { status: 'done', answerText: 'Квест по Бресту', sources: [], ...(degraded ? { retrievalDegraded: true } : {}) },
    eval: { pass: true, failures: [], warnings: [], metrics: {} },
  })
  const result = (id: string, degraded: boolean[]) => ({ id, group: 'place', lang: 'ru', turns: degraded.map(turn) })
  const meta = { provider: 'ask', askUrl: 'http://service.test', modelUrl: 'http://model.test', model: 'm', startedAt: '2026-12-22T10:00:00.000Z', durationSec: 1 }

  it('сводка считает такие ходы, отчёт называет их число и переменную таймаута; без них строки нет', () => {
    const results = [result('a', [true, false]), result('b', [true])]
    expect(summarize(results)).toMatchObject({ turns: 3, passed: 3, degraded: 2 })
    const report = renderReport(meta, results)
    expect(report).toContain('Подбор без лексической половины')
    expect(report).toContain('2 из 3 ходов')
    expect(report).toContain('AI_ASSIST_LEXICAL_TIMEOUT_MS')
    const clean = [result('a', [false])]
    expect(summarize(clean).degraded).toBe(0)
    expect(renderReport(meta, clean)).not.toContain('Подбор без лексической половины')
  })
})

describe('вид маршрута квеста — по тегам каталога, а не только по названию (#5281, п.8)', () => {
  const question = 'Едем в Брест на выходные. Есть пеший квест по городу?'
  const [tagged, city, hike] = toCards([
    { type: 'quest', title: 'Вдоль Мухавца: от порта к крепости', url: 'https://metravel.by/quests/7/muhavec', snippet: 'Городской квест по городу Брест (Беларусь)', route_kind: 'bike' },
    { type: 'quest', title: 'Квест по Бресту', url: 'https://metravel.by/quests/2/brest', snippet: 'Городской квест по городу Брест (Беларусь)' },
    { type: 'quest', title: 'Тропа над Бугом', url: 'https://metravel.by/quests/8/bug', snippet: 'Городской квест по городу Брест (Беларусь)', route_kind: 'foot' },
  ])
  const link = (card: { title: string; url: string }) => `[${card.title}](${card.url})`

  it('карточка контура несёт вид маршрута из события trace; постороннее значение не принимается', () => {
    expect([tagged.routeKind, city.routeKind, hike.routeKind]).toEqual(['bike', undefined, 'foot'])
    expect(toCards([{ type: 'quest', title: 'x', url: 'u', snippet: '', route_kind: 'boat' }])[0].routeKind).toBeUndefined()
  })

  it('велоквест с тегом без слова «вело» в названии на «пеший квест» не подтверждён; городской и пеший — подтверждены', () => {
    expect(findSubstitutedCards({ question }, link(tagged), [tagged, city]).named).toEqual([{ card: tagged, condition: 'вид «пеший маршрут»' }])
    // До правки оценщик читал только название: квест с тегом `bike` считался городским.
    expect(findSubstitutedCards({ question }, link(tagged), [{ ...tagged, routeKind: undefined }, city]).named).toEqual([])
    expect(findSubstitutedCards({ question }, link(city), [tagged, city]).named).toEqual([])
    expect(findSubstitutedCards({ question }, link(hike), [tagged, hike]).named).toEqual([])
  })
})
