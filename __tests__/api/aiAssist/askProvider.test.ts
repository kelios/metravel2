import { TextDecoder as NodeTextDecoder, TextEncoder as NodeTextEncoder } from 'node:util'

import { ASK_HISTORY_TEXT_LIMIT, AskError, HttpAskClient, askErrorFromResponse, createAskClient, parseAskSseEvent } from '@/api/aiAssist/askProvider'
import type { AiHistoryItem } from '@/api/aiAssist/types'
import { applyAskEvent, createAskStreamState, finishAskStream } from '@/api/aiAssist/askStreamState'

const sse = (...events: Array<[string, Record<string, unknown>]>): string =>
  events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join('')

const sourcePayload = {
  type: 'travel',
  source_id: 816,
  title: 'Ярмарки Польши',
  url: 'https://metravel.by/travels/816',
  path: '/travels/816',
  snippet: 'Рождественские ярмарки Кракова',
  score: 0.8,
}

const streamBody = (parts: string[]) => {
  const encoder = new NodeTextEncoder()
  let index = 0
  const cancel = jest.fn(async () => undefined)
  return {
    cancel,
    stream: {
      getReader: () => ({
        read: async () =>
          index < parts.length ? { value: encoder.encode(parts[index++]), done: false } : { value: undefined, done: true },
        cancel,
      }),
    },
  }
}

const makeResponse = (init: { status?: number; body?: unknown; text?: string; headers?: Record<string, string> }) =>
  ({
    ok: (init.status ?? 200) >= 200 && (init.status ?? 200) < 300,
    status: init.status ?? 200,
    headers: { get: (name: string) => init.headers?.[name] ?? null },
    body: init.body ?? null,
    text: async () => init.text ?? '',
  }) as unknown as Response

const history: AiHistoryItem[] = [
  { role: 'user', text: 'Какие квесты есть в Гродно?' },
  { role: 'assistant', text: 'Смотрите квест по Гродно.' },
]

describe('aiAssist провайдер ask (#2884)', () => {
  const originalDecoder = (globalThis as { TextDecoder?: unknown }).TextDecoder
  beforeAll(() => {
    ;(globalThis as { TextDecoder?: unknown }).TextDecoder = NodeTextDecoder
  })
  afterAll(() => {
    ;(globalThis as { TextDecoder?: unknown }).TextDecoder = originalDecoder
  })

  it('разбирает именованные события SSE: sources в форме AiSource, text и done с числами сервера', () => {
    const sources = parseAskSseEvent(`event: sources\ndata: ${JSON.stringify({ sources: [sourcePayload, { type: 'other', url: 'x' }], degraded: true, remaining: '17' })}`)
    expect(sources).toEqual({
      name: 'sources',
      data: {
        sources: [{ ...sourcePayload, source_id: '816' }],
        degraded: true,
        remaining: 17,
      },
    })
    expect(parseAskSseEvent('event: text\ndata: {"text":"Привет"}')).toEqual({ name: 'text', data: { text: 'Привет' } })
    expect(parseAskSseEvent('event: done\ndata: {"status":"off_topic","reason":"offtopic_warning","strikes":2,"strikes_to_block":3}')).toEqual({
      name: 'done',
      data: { status: 'off_topic', reason: 'offtopic_warning', strikes: 2, strikesToBlock: 3, removedLinks: 0, fallback: false, relabeled: 0, droppedDescriptions: 0, ungroundedNumbers: 0, usage: null, remaining: null, turnId: null },
    })
    // #3291: счётчики стража содержания и флаг запасного ответа; мусор в них не ломает разбор.
    expect(parseAskSseEvent('event: done\ndata: {"status":"done","removed_links":0,"relabeled":2,"dropped_descriptions":1,"ungrounded_numbers":1,"fallback":true}')).toMatchObject({
      name: 'done',
      data: { status: 'done', relabeled: 2, droppedDescriptions: 1, ungroundedNumbers: 1, fallback: true },
    })
    expect(parseAskSseEvent('event: done\ndata: {"status":"done","relabeled":"много","fallback":"да"}')).toMatchObject({ data: { relabeled: 0, fallback: false } })
    // #3345: пустая подсказка — `fallback` с причиной `no_material`; запасной ответ стража причины не несёт, чужая причина не читается.
    expect(parseAskSseEvent('event: done\ndata: {"status":"done","removed_links":0,"fallback":true,"reason":"no_material"}')).toMatchObject({ data: { status: 'done', fallback: true, reason: 'no_material' } })
    expect(parseAskSseEvent('event: done\ndata: {"status":"done","removed_links":0,"fallback":true}')).toMatchObject({ data: { fallback: true, reason: null } })
    expect(parseAskSseEvent('event: done\ndata: {"status":"done","fallback":true,"reason":"что-то новое"}')).toMatchObject({ data: { fallback: true, reason: null } })
    expect(parseAskSseEvent('event: done\ndata: {"status":"done","removed_links":1,"remaining":18,"usage":{"prompt_tokens":100,"completion_tokens":20,"ttft_ms":50,"tokens_per_s":40}}')).toMatchObject({
      name: 'done',
      data: { status: 'done', removedLinks: 1, remaining: 18, usage: { prompt_tokens: 100, completion_tokens: 20, ttft_ms: 50, tokens_per_s: 40 } },
    })
    // #3290: группа карточки доходит до экрана; незнакомое значение — обычная карточка.
    const grouped = parseAskSseEvent(
      `event: sources\ndata: ${JSON.stringify({ sources: [{ ...sourcePayload, group: 'page' }, { ...sourcePayload, source_id: 2, group: 'nearby' }, { ...sourcePayload, source_id: 3, group: 'pinned' }] })}`,
    )
    expect(grouped).toMatchObject({ name: 'sources', data: { sources: [{ source_id: '816', group: 'page' }, { source_id: '2', group: 'nearby' }, { source_id: '3' }] } })
    expect((grouped as { data: { sources: Record<string, unknown>[] } }).data.sources[2]).not.toHaveProperty('group')
    // Неизвестный статус не ломает экран — ход завершается ошибкой; чужие события и битый JSON пропускаются.
    expect(parseAskSseEvent('event: done\ndata: {"status":"weird"}')).toMatchObject({ name: 'done', data: { status: 'error' } })
    expect(parseAskSseEvent('event: ping\ndata: {}')).toBeNull()
    expect(parseAskSseEvent('event: text\ndata: {oops')).toBeNull()
    expect(parseAskSseEvent('data: {"text":"без имени"}')).toBeNull()
  })

  // #3295: поля показа карточки под ответом — обложка, место, координаты.
  it('#3295: поля показа карточки приходят в событии sources; старая служба их не шлёт — полей нет вовсе', () => {
    const parse = (source: Record<string, unknown>) =>
      (parseAskSseEvent(`event: sources\ndata: ${JSON.stringify({ sources: [source], degraded: false, remaining: 1 })}`) as { data: { sources: Record<string, unknown>[] } }).data.sources[0]
    expect(parse({ ...sourcePayload, cover: 'https://metravel.by/travel-image/816.webp', city: null, country: ' Польша ', lat: 50.06, lng: 19.94 })).toMatchObject({
      cover: 'https://metravel.by/travel-image/816.webp',
      city: null,
      country: 'Польша',
      lat: 50.06,
      lng: 19.94,
    })
    // Обложка — только абсолютный http(s)-адрес; координаты — только парой и в пределах карты.
    expect(parse({ ...sourcePayload, cover: '/relative.webp', city: 'Гродно', country: '', lat: 53.6, lng: null })).toMatchObject({ cover: null, city: 'Гродно', country: null, lat: null, lng: null })
    expect(parse({ ...sourcePayload, cover: 'javascript:alert(1)', lat: 153.6, lng: 23.8 })).toMatchObject({ cover: null, lat: null, lng: null })
    // Старая служба: ни одного поля показа — экран рисует источник прежней строкой.
    const plain = parse(sourcePayload)
    for (const field of ['cover', 'city', 'country', 'lat', 'lng']) expect(plain).not.toHaveProperty(field)
  })

  // #3296: идентификатор хода для оценки и сам голос.
  it('#3296: `done` несёт идентификатор хода; голос — POST /ai/feedback, причина только у «Не помогло»; отказ службы — false', async () => {
    expect(parseAskSseEvent('event: done\ndata: {"status":"done","turn_id":"0b6f3c1e-8a55-4f6e-9a3e-2f1d6c7b8a90"}')).toMatchObject({
      name: 'done',
      data: { status: 'done', turnId: '0b6f3c1e-8a55-4f6e-9a3e-2f1d6c7b8a90' },
    })
    // Старая служба поле не отдаёт; не строка — не идентификатор.
    expect(parseAskSseEvent('event: done\ndata: {"status":"done"}')).toMatchObject({ data: { turnId: null } })
    expect(parseAskSseEvent('event: done\ndata: {"status":"done","turn_id":42}')).toMatchObject({ data: { turnId: null } })

    const fetchImpl = jest.fn(async () => makeResponse({ status: 204 }))
    const client = new HttpAskClient('https://assist.test/', { fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(await client.feedback({ turnId: 't-1', vote: 'down', reason: 'facts' })).toBe(true)
    expect(await client.feedback({ turnId: 't-1', vote: 'up', reason: 'place' })).toBe(true)
    expect(await client.feedback({ turnId: 't-2', vote: 'down' })).toBe(true)
    const calls = fetchImpl.mock.calls as unknown as Array<[string, { method: string; body: string }]>
    expect(calls.map(([url, init]) => [url, init.method, JSON.parse(init.body)])).toEqual([
      ['https://assist.test/ai/feedback', 'POST', { turn_id: 't-1', vote: 'down', reason: 'facts' }],
      // У «Помогло» причины нет, даже если её передали.
      ['https://assist.test/ai/feedback', 'POST', { turn_id: 't-1', vote: 'up' }],
      ['https://assist.test/ai/feedback', 'POST', { turn_id: 't-2', vote: 'down' }],
    ])
    // Ход неизвестен, лимит, сеть недоступна — false без исключения.
    for (const status of [404, 429, 500]) {
      const failing = new HttpAskClient('', { fetchImpl: (async () => makeResponse({ status })) as unknown as typeof fetch })
      expect(await failing.feedback({ turnId: 't-1', vote: 'up' })).toBe(false)
    }
    const offline = new HttpAskClient('', { fetchImpl: (async () => Promise.reject(new Error('offline'))) as unknown as typeof fetch })
    expect(await offline.feedback({ turnId: 't-1', vote: 'up' })).toBe(false)
  })

  it('один POST /ai/ask с q, locale и history; поток отдаёт источники, накопленный текст и done', async () => {
    const { stream, cancel } = streamBody([
      sse(['sources', { sources: [sourcePayload], degraded: false, remaining: 19 }]),
      `event: text\ndata: {"text":"Загляните в "}\n\nevent: text\ndata: {"text":"Загляните в [Ярмарки](https://metravel.by/trav`,
      `els/816)"}\n\n`,
      sse(['done', { status: 'done', removed_links: 1, usage: { prompt_tokens: 100, completion_tokens: 20, ttft_ms: 50, tokens_per_s: 40 }, remaining: 19 }]),
    ])
    const fetchImpl = jest.fn(async () => makeResponse({ body: stream }))
    const client = createAskClient('http://127.0.0.1:8787/', { fetchImpl: fetchImpl as unknown as typeof fetch })
    const onSources = jest.fn()
    const onText = jest.fn()

    const result = await client.ask({ question: 'А какой из них подойдёт детям?', locale: 'ru', history, onSources, onText })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://127.0.0.1:8787/ai/ask')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({ q: 'А какой из них подойдёт детям?', locale: 'ru', history })

    // #2897: источник страницы уходит полем `source {type, id}`; без него поле в теле отсутствует.
    const withSource = jest.fn(async () => makeResponse({ status: 503, body: { error: 'generator_unavailable' } }))
    await expect(
      createAskClient('', { fetchImpl: withSource as unknown as typeof fetch }).ask({ question: 'Что рядом?', locale: 'ru', history: [], source: { type: 'quest', id: 12 } }),
    ).rejects.toMatchObject({ kind: 'unavailable' })
    expect(JSON.parse(String((withSource.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ q: 'Что рядом?', locale: 'ru', history: [], source: { type: 'quest', id: 12 } })
    expect(onSources).toHaveBeenCalledWith({ sources: [{ ...sourcePayload, source_id: '816' }], degraded: false, remaining: 19 })
    expect(onText.mock.calls.map(([text]) => text)).toEqual(['Загляните в ', 'Загляните в [Ярмарки](https://metravel.by/travels/816)'])
    expect(result).toEqual({
      sources: [{ ...sourcePayload, source_id: '816' }],
      text: 'Загляните в [Ярмарки](https://metravel.by/travels/816)',
      done: { status: 'done', reason: null, strikes: null, strikesToBlock: null, removedLinks: 1, fallback: false, relabeled: 0, droppedDescriptions: 0, ungroundedNumbers: 0, usage: { prompt_tokens: 100, completion_tokens: 20, ttft_ms: 50, tokens_per_s: 40 }, remaining: 19, turnId: null },
    })
    expect(cancel).toHaveBeenCalled()
  })

  it('reduces accepted events without transport or callback side effects, and preserves EOF/terminal semantics', () => {
    const initial = createAskStreamState()
    const invalid = parseAskSseEvent('event: text\ndata: {broken')
    const unknown = parseAskSseEvent('event: ping\ndata: {}')
    expect(applyAskEvent(initial, invalid).state).toBe(initial)
    expect(applyAskEvent(initial, unknown).effect).toEqual({ kind: 'none' })
    const event = (name: string, value: Record<string, unknown>) => parseAskSseEvent(sse([name, value]))
    const first = applyAskEvent(initial, event('sources', { sources: [sourcePayload, {
      type: 'trail', group: 'world', source_id: 'Q123', title: 'Synthetic trail', url: 'https://example.test/trail', attribution: 'Fixture',
    }], world_layer_url: 'https://example.test/layer' }))
    expect(first.effect.kind).toBe('sources')
    expect(finishAskStream(first.state)).toMatchObject({ world: [{ source_id: 'Q123' }], worldLayerUrl: 'https://example.test/layer', done: { status: 'unavailable' } })
    const replaced = applyAskEvent(first.state, event('sources', { sources: [] }))
    expect(finishAskStream(replaced.state)).not.toHaveProperty('worldLayerUrl')
    expect(finishAskStream(replaced.state)).not.toHaveProperty('world')
    expect(initial.sources).toEqual([])
    expect(first.state.world).toHaveLength(1)
    const text1 = applyAskEvent(replaced.state, event('text', { text: 'first part' }))
    const text2 = applyAskEvent(text1.state, event('text', { text: 'replacement' }))
    expect(text2.effect).toEqual({ kind: 'text', text: 'replacement' })
    expect(finishAskStream(text2.state)).toMatchObject({ text: 'replacement', done: { status: 'unavailable' } })
    const terminal = applyAskEvent(text2.state, event('done', { status: 'done', turn_id: 'fixture' }))
    const ignored = applyAskEvent(terminal.state, event('text', { text: 'late' }))
    expect(ignored.state).toBe(terminal.state)
    expect(ignored.effect).toEqual({ kind: 'none' })
    expect(applyAskEvent(terminal.state, event('done', { status: 'error' })).state).toBe(terminal.state)
    expect(finishAskStream(terminal.state)).toMatchObject({ text: 'replacement', done: { status: 'done', turnId: 'fixture' } })
  })

  it('keeps transport callback ordering and ignores late events in the buffered response', async () => {
    const fetchImpl = jest.fn(async () => makeResponse({ text: sse(
      ['sources', { sources: [sourcePayload] }], ['text', { text: 'one' }], ['text', { text: 'two' }],
      ['done', { status: 'done' }], ['text', { text: 'late' }],
    ) }))
    const seen: string[] = []
    const result = await createAskClient('', { fetchImpl: fetchImpl as unknown as typeof fetch }).ask({
      question: 'fixture', locale: 'ru', history: [],
      onSources: () => { seen.push('sources') }, onText: text => { seen.push(text) },
    })
    expect(seen).toEqual(['sources', 'one', 'two'])
    expect(result.text).toBe('two')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('история длиннее серверного потолка обрезается до ASK_HISTORY_TEXT_LIMIT, а не получает 400', async () => {
    const fetchImpl = jest.fn(async () => makeResponse({ text: sse(['done', { status: 'no_sources' }]) }))
    const client = new HttpAskClient('', { fetchImpl: fetchImpl as unknown as typeof fetch })
    const longAnswer = 'а'.repeat(ASK_HISTORY_TEXT_LIMIT + 300)
    await client.ask({ question: 'А там музеи?', locale: 'ru', history: [history[0], { role: 'assistant', text: longAnswer }] })
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body)).history).toEqual([history[0], { role: 'assistant', text: longAnswer.slice(0, ASK_HISTORY_TEXT_LIMIT) }])
  })

  it('same-origin адрес: пустой base → относительный /ai/ask; без ReadableStream SSE читается из text()', async () => {
    const fetchImpl = jest.fn(async () =>
      makeResponse({ text: sse(['sources', { sources: [], degraded: false, remaining: 19 }], ['done', { status: 'no_sources' }]) }),
    )
    const client = new HttpAskClient('', { fetchImpl: fetchImpl as unknown as typeof fetch })
    const result = await client.ask({ question: 'Исландия зимой', locale: 'ru', history: [] })
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe('/ai/ask')
    expect(result.sources).toEqual([])
    expect(result.done.status).toBe('no_sources')
  })

  it('поток оборвался без done → unavailable, источники и текст сохраняются', async () => {
    const { stream } = streamBody([sse(['sources', { sources: [sourcePayload], degraded: false, remaining: 19 }], ['text', { text: 'Начало' }])])
    const client = createAskClient('', { fetchImpl: (async () => makeResponse({ body: stream })) as unknown as typeof fetch })
    const result = await client.ask({ question: 'q', locale: 'ru', history: [] })
    expect(result.done.status).toBe('unavailable')
    expect(result.text).toBe('Начало')
    expect(result.sources).toHaveLength(1)
  })

  it('коды отказа сервера → виды ошибок экрана с Retry-After и strikes', () => {
    expect(askErrorFromResponse(429, { error: 'limit', retry_after_sec: 3600 }, '7200')).toMatchObject({ kind: 'limit', status: 429, retryAfterSec: 3600 })
    expect(askErrorFromResponse(429, { error: 'offtopic_blocked', strikes: 3 }, '120')).toMatchObject({ kind: 'offtopic_blocked', retryAfterSec: 120, strikes: 3, strikesToBlock: null })
    // #3479: порог блокировки служба называет и в отказе — он настраивается (`AI_ASK_OFFTOPIC_STRIKES`).
    expect(askErrorFromResponse(429, { error: 'offtopic_blocked', strikes: 5, strikes_to_block: 5 }, '120')).toMatchObject({ kind: 'offtopic_blocked', strikes: 5, strikesToBlock: 5 })
    expect(askErrorFromResponse(429, { error: 'busy' }, null)).toMatchObject({ kind: 'busy', retryAfterSec: 30 })
    expect(askErrorFromResponse(503, { error: 'generator_unavailable' }, '30')).toMatchObject({ kind: 'unavailable', status: 503, retryAfterSec: 30 })
    expect(askErrorFromResponse(503, { error: 'busy' }, '15')).toMatchObject({ kind: 'busy', retryAfterSec: 15 })
    expect(askErrorFromResponse(502, null, null)).toMatchObject({ kind: 'unavailable', status: 502 })
  })

  it('отказ до потока бросает AskError по телу ответа; сеть и таймаут — unavailable, отмена — aborted', async () => {
    const limited = createAskClient('', {
      fetchImpl: (async () => makeResponse({ status: 429, text: JSON.stringify({ error: 'limit', retry_after_sec: 100 }), headers: { 'Retry-After': '100' } })) as unknown as typeof fetch,
    })
    await expect(limited.ask({ question: 'q', locale: 'ru', history: [] })).rejects.toMatchObject({ name: 'AskError', kind: 'limit', retryAfterSec: 100 })

    const down = createAskClient('', {
      fetchImpl: (async () => {
        throw new TypeError('Failed to fetch')
      }) as unknown as typeof fetch,
    })
    await expect(down.ask({ question: 'q', locale: 'ru', history: [] })).rejects.toMatchObject({ kind: 'unavailable' })

    const slow = createAskClient('', {
      timeoutMs: 5,
      fetchImpl: ((_: string, init: RequestInit) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))))) as unknown as typeof fetch,
    })
    await expect(slow.ask({ question: 'q', locale: 'ru', history: [] })).rejects.toMatchObject({ kind: 'unavailable' })

    const controller = new AbortController()
    const cancelled = createAskClient('', {
      fetchImpl: ((_: string, init: RequestInit) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))))) as unknown as typeof fetch,
    })
    const pending = cancelled.ask({ question: 'q', locale: 'ru', history: [], signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' })
    expect(new AskError('busy', 'x', { retryAfterSec: 5 })).toMatchObject({ name: 'AskError', kind: 'busy', retryAfterSec: 5, strikes: null })
  })
})
